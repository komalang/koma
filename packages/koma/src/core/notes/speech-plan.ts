import { type Child, type Node, text, textOf } from '../lang/tree'
import { noteSegments } from './asides'
import { withoutComments } from './comments'
import { parseMarkdownContent } from './read'
import { parseStepCue } from './step-cue'

/** A run of text to speak, and the standard-speed seconds of silence before the next (PRS-011). */
export type SpeechPart = { text: string; pause?: number }
/**
 * One item in a step-synchronized speech timeline (LANG-004, PRS-011). A step holds the pause
 * written beside its cue, before or after it.
 */
export type SpeechStepPart =
  | { kind: 'speak'; parts: SpeechPart[] }
  | { kind: 'step'; before?: number; after?: number }
/**
 * Standard-speed seconds of silence added to the voice's own sentence gap of about 0.3 (PRS-011):
 * at a line break, at a blank line, before and after a page turns, and on a page with no speech.
 */
export const SPEECH_PAUSE = { line: 0.5, blank: 1.0, leave: 0.6, arrive: 0.9, silent: 2 } as const
export const SPEECH_SPEEDS = [0.85, 1, 1.15] as const
export type SpeechSpeed = (typeof SPEECH_SPEEDS)[number]

/** One of the speeds, or undefined for any other value, as a saved or sent rate is read. */
export const speechSpeedOf = (value: unknown): SpeechSpeed | undefined =>
  SPEECH_SPEEDS.find((rate) => rate === value)

/** How a speed reads on its control, everywhere: 0.85×, 1.0×, 1.15× (PRS-011). */
export const rateLabel = (rate: SpeechSpeed) => `${rate === 1 ? '1.0' : rate}×`

/** The next of the three rates, round to the first: one compact button steps through them. */
export const nextSpeed = (rate: SpeechSpeed): SpeechSpeed =>
  SPEECH_SPEEDS[(SPEECH_SPEEDS.indexOf(rate) + 1) % SPEECH_SPEEDS.length] ?? 1

export function speechSeconds(standardSec: number, rate: SpeechSpeed) {
  return standardSec / rate
}

/** Standard-speed seconds of a talk: its pages' speech and the pauses as each page turns. */
export function talkSeconds(pages: readonly number[]) {
  return pages.reduce((total, seconds, index) => {
    if (!seconds) return total + SPEECH_PAUSE.silent
    const arrive = index ? SPEECH_PAUSE.arrive : 0
    return total + arrive + seconds + (index + 1 < pages.length ? SPEECH_PAUSE.leave : 0)
  }, 0)
}

const entity = new Map([
  ['&amp;', '&'],
  ['&lt;', '<'],
  ['&gt;', '>'],
  ['&quot;', '"'],
  ['&apos;', "'"],
  ['&nbsp;', ' '],
])

function spokenEntity(value: string): string {
  const match = /^&#(x[\da-f]+|\d+);$/i.exec(value)?.[1]
  const point = match
    ? Number(match.startsWith('x') || match.startsWith('X') ? `0${match}` : match)
    : 0
  return point > 0 && point <= 0x10ffff && (point < 0xd800 || point > 0xdfff)
    ? String.fromCodePoint(point)
    : (entity.get(value) ?? value)
}

function tidySpeech(value: string): string {
  return value
    .replace(/\s+/gu, ' ')
    .replace(/ +(?=[,.;:!?、。！？])/g, '')
    .trim()
}

// How the notes' lines reach the plan: a line the notes' structure ends, a blank line and a step
// cue, beside the line breaks written in the text.
const LINE = '\v'
const BLANK = '\f'
const CUE = '\0'
const edges = new Map([
  ...['p', 'h', 'li', 'tr', 'quote', 'pre', 'hr'].map((head) => [head, LINE] as const),
  ['td', ' '],
  ['th', ' '],
])
const authored = (value: string) => value.replace(/[\0\v\f]/g, ' ')

const SENTENCE_END = /[。．.！？!?…][」』）)】\]"'”’]*$/u
const SPEAKABLE = /[\p{L}\p{N}]/u

/** The silence a run of space holds: a line break only counts where it ends a sentence. */
function pauseOf(space: string, before: string): number {
  if (space.includes(BLANK)) return SPEECH_PAUSE.blank
  return space.includes(LINE) || (space.includes('\n') && SENTENCE_END.test(before))
    ? SPEECH_PAUSE.line
    : 0
}

/** The spoken words of notes, with the marks above in the space between them. */
function spokenText(rows: readonly { body: string }[]): string {
  let out = ''
  const readAll = (children: readonly Child[], source: string) => {
    let end: number | undefined
    for (const child of children) {
      if (typeof child === 'string') {
        out += authored(child)
        continue
      }
      const { at } = child
      if (end !== undefined && at && /\n[ \t\r>]*\n/.test(source.slice(end, at.from))) out += BLANK
      read(child, source)
      if (at) end = at.to
    }
  }
  const read = (child: Node, source: string) => {
    switch (child.head) {
      case 'note-direction':
        if (parseStepCue(textOf(child)).isCue) out += CUE
        return
      case 'raw':
        if (text(child, 'format') === 'entity') out += authored(spokenEntity(textOf(child)))
        return
      case 'br':
        out += '\n'
        return
      case 'fn':
      case 'fnref':
        return
      case 'img':
        if (child.children.length === 0) out += authored(text(child, 'alt') ?? '')
        break
    }
    const edge = edges.get(child.head) ?? ''
    out += edge
    readAll(child.children, source)
    out += edge
  }
  for (const { body } of rows) {
    out += BLANK
    for (const segment of noteSegments(body)) {
      if (segment.aside) {
        out += LINE
        continue
      }
      const source = withoutComments(segment.text)
      if (/^[ \t\r]*\n/.test(source)) out += BLANK
      readAll(parseMarkdownContent(source, true).blocks, source)
      if (/\n[ \t\r]*$/.test(source)) out += BLANK
    }
  }
  return out
}

/**
 * Plans spoken chunks and `[[>]]` / `[[> memo]]` step-advance cues in reading order (LANG-004,
 * PRS-011). Plain stage directions, unspoken `[[` blocks, and comments are omitted.
 */
export function planSpeechSteps(rows: readonly { body: string }[]): SpeechStepPart[] {
  const timeline: SpeechStepPart[] = []
  let parts: SpeechPart[] = []
  let buffer = ''
  const said = (pause = 0) => {
    const spoken = tidySpeech(buffer)
    const last = parts.at(-1)
    // Marks alone are no speech of their own: they stay with the words beside them.
    if (SPEAKABLE.test(spoken)) parts.push({ text: spoken, ...(pause ? { pause } : {}) })
    else if (spoken && last) last.text += ` ${spoken}`
    else return
    buffer = ''
  }
  const flush = () => {
    said()
    const last = parts.at(-1)
    if (last) {
      delete last.pause
      timeline.push({ kind: 'speak', parts })
    }
    parts = []
    buffer = ''
  }
  let before = ''
  for (const [, word, space = ''] of spokenText(rows).matchAll(/([^\s\0]+)|([\s\0]+)/g)) {
    if (word) {
      buffer += word
      before = word
      continue
    }
    let pause = before ? pauseOf(space, before) : 0
    const [first = '', ...after] = space.split(CUE)
    if (!after.length) {
      if (pause) said(pause)
      buffer += ' '
      continue
    }
    flush()
    // The pause falls on the side of the cue where it is written, and only once.
    const take = (side: string) => {
      const mine = pause && pauseOf(side, before) === pause ? pause : 0
      if (mine) pause = 0
      return mine
    }
    const held = take(first)
    for (const [index, side] of after.entries()) {
      const rest = take(side)
      timeline.push({
        kind: 'step',
        ...(index === 0 && held ? { before: held } : {}),
        ...(rest ? { after: rest } : {}),
      })
    }
  }
  flush()
  // Nothing is said after the last cues, so they do not wait for it.
  const spoken = timeline.findLastIndex((part) => part.kind === 'speak')
  return timeline.map((part, index) =>
    part.kind === 'step' && index > spoken ? { kind: 'step' } : part,
  )
}

/**
 * The spoken text of a page's notes (PRS-011): stage directions, unspoken `[[` blocks and
 * comments are left out (LANG-004). Keep adjacent inlines in reading order.
 */
export function planSpeech(rows: readonly { body: string }[]): SpeechPart[] {
  const whole: SpeechPart[] = []
  let held = 0
  for (const item of planSpeechSteps(rows)) {
    if (item.kind === 'step') {
      held = Math.max(held, item.before ?? 0, item.after ?? 0)
      continue
    }
    const [first, ...rest] = item.parts.map((part) => ({ ...part }))
    const last = whole.at(-1)
    if (last && held) last.pause = held
    // A cue with no break beside it does not break the words either.
    if (last && first && !held) {
      last.text = tidySpeech(`${last.text} ${first.text}`)
      if (first.pause) last.pause = first.pause
      whole.push(...rest)
    } else if (first) whole.push(first, ...rest)
    held = 0
  }
  return whole
}
