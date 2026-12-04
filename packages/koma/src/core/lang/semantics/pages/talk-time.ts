/**
 * The planned time of a talk (LANG-029): a page's `duration:` and the deck's `total-duration:`,
 * written as minutes and seconds (`1:03`, `20:00`).
 * Notes are prose for the presenter (LANG-004) and are not read for time; a first notes line that
 * looks like a time sum is only offered a move into `duration:`, never taken as one.
 */

import { startsComment } from '../../format/comment-mark'
import { type Node, text } from '../../tree'

/** Minutes and seconds, as a setting takes them: `1:03`, `20:00`, `120:00`. */
const CLOCK = /^(\d{1,3}):([0-5]\d)$/

/** A `duration:` or `total-duration:` value in seconds, or undefined when it is not `m:ss`. */
export function readClock(value: string): number | undefined {
  const read = CLOCK.exec(value.trim())
  return read ? Number(read[1]) * 60 + Number(read[2]) : undefined
}

/** A page's planned time, when its `duration:` is minutes and seconds. */
export function plannedTime(page: Node): { time?: number } {
  const written = text(page, 'duration')
  const seconds = written === undefined ? undefined : readClock(written)
  return seconds === undefined ? {} : { time: seconds }
}

/** `seconds` as a setting writes them: whole minutes, then two digits of seconds. */
export const spellClock = (seconds: number) => {
  const whole = Math.max(0, Math.round(seconds))
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

const TERM = String.raw`\d{1,3}:[0-5]\d`
/** `0:59 + 0:04 = 1:03`, `0:45 + 0:15`, or a lone `1:03`, with spaces anywhere between. */
const NOTES_TIME = new RegExp(
  String.raw`^\s*(${TERM}(?:\s*\+\s*${TERM})*)(?:\s*=\s*(${TERM}))?\s*$`,
)

/**
 * The page time a notes line looks like it states: the value after `=`, else the sum of its terms
 * (the time of this page, not a running total). Undefined when the line is not of that form.
 */
export function notesTimeLine(line: string): number | undefined {
  const read = NOTES_TIME.exec(line)
  if (!read) return undefined
  if (read[2] !== undefined) return readClock(read[2])
  return (read[1] ?? '').split('+').reduce((sum, term) => sum + (readClock(term) ?? 0), 0)
}

/** The first line of a notes body that holds anything but a `;` comment, with its place. */
export function firstNotesLine(
  src: string,
  body: { from: number; to: number },
): { from: number; to: number; text: string } | undefined {
  let at = body.from
  while (at < body.to) {
    const end = src.indexOf('\n', at)
    const to = end < 0 || end > body.to ? body.to : end
    const text = src.slice(at, to).replace(/\r$/, '')
    if (text.trim() && !startsComment(text)) return { from: at, to, text }
    at = to + 1
  }
  return undefined
}

/** Where a page's `duration:` would go, and the notes the line to move is in. */
export interface TimeMove {
  /** The start of the page's `---` closing line, when it has a settings block. */
  settingsClose?: number
  /** Where a new settings block would start: the page's first written line. */
  contentStart: number
  notes: { from: number; to: number; body: { from: number; to: number } }
  line: { from: number; to: number }
  seconds: number
}

/**
 * The one change that moves a notes time line into the page's `duration:` (LANG-029): the line
 * is taken out of the notes (the notes too, when nothing else is in them) and `duration: m:ss` is
 * written at the end of the page's settings, in a new block when it has none. Everything between
 * stays.
 */
export function moveTimeFix(
  src: string,
  move: TimeMove,
): { from: number; to: number; insert: string } {
  const eol = src.includes('\r\n') ? '\r\n' : '\n'
  const setting = `duration: ${spellClock(move.seconds)}${eol}`
  const lineEnd = (at: number) => {
    const end = src.indexOf('\n', at)
    return end < 0 ? src.length : end + 1
  }
  // What else the notes hold besides the line: blank lines and comments only leave them empty.
  const rest =
    src.slice(move.notes.body.from, move.line.from) +
    src.slice(lineEnd(move.line.to), move.notes.body.to)
  const empty = rest.trim() === ''
  let cutFrom = empty ? move.notes.from : move.line.from
  const cutTo = empty ? lineEnd(move.notes.to) : lineEnd(move.line.to)
  // Notes taken out whole take the blank line that parted them from what came before.
  if (empty) {
    const before = src.slice(0, cutFrom)
    const blank = /(?:\r?\n)([ \t]*\r?\n)$/.exec(before)
    if (blank) cutFrom -= blank[1]?.length ?? 0
  }
  const from = move.settingsClose ?? move.contentStart
  const head = move.settingsClose === undefined ? `---${eol}${setting}---${eol}${eol}` : setting
  return { from, to: cutTo, insert: head + src.slice(from, cutFrom) }
}
