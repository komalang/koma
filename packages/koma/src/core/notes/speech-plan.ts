import { type Child, text, textOf } from '../lang/tree'
import { noteSegments } from './asides'
import { withoutComments } from './comments'
import { parseMarkdownContent } from './read'

/** A run of text to speak; pages are spoken with natural gaps, and notes hold no pauses. */
export type SpeechPart = { text: string }
export const SPEECH_SPEEDS = [0.85, 1, 1.15] as const
export type SpeechSpeed = (typeof SPEECH_SPEEDS)[number]

export function speechSeconds(standardSec: number, rate: SpeechSpeed) {
  return standardSec / rate
}

const boundaries = new Set(['p', 'h', 'li', 'tr', 'td', 'th', 'quote', 'pre', 'br', 'hr'])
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

/**
 * The spoken text of a page's notes (PRS-011): stage directions, unspoken `[[` blocks and
 * comments are left out (LANG-004). Keep adjacent inlines in reading order.
 */
export function planSpeech(rows: readonly { body: string }[]): SpeechPart[] {
  let buffer = ''
  const read = (child: Child) => {
    if (typeof child === 'string') {
      buffer += child
      return
    }
    switch (child.head) {
      case 'note-direction':
        return
      case 'raw':
        if (text(child, 'format') === 'entity') buffer += spokenEntity(textOf(child))
        return
      case 'fn':
      case 'fnref':
        return
      case 'img':
        if (child.children.length === 0) buffer += text(child, 'alt') ?? ''
        break
    }
    if (boundaries.has(child.head)) buffer += ' '
    child.children.forEach(read)
    if (boundaries.has(child.head)) buffer += ' '
  }
  for (const { body } of rows)
    for (const segment of noteSegments(body)) {
      if (segment.aside) continue
      parseMarkdownContent(withoutComments(segment.text), true).blocks.forEach(read)
      buffer += ' '
    }
  const spoken = tidySpeech(buffer)
  return spoken ? [{ text: spoken }] : []
}
