/**
 * Unspoken note blocks (LANG-004): inside speaker notes, a line of `[[` alone in column 0 opens a
 * block of Markdown that is shown to the speaker and never read aloud, and a line of `]]` alone in
 * column 0 closes it. An unclosed block runs to the end of the notes. The recommended form indents
 * the block's lines by two spaces, as Koma indents structure; that indent is not part of the
 * Markdown. The same lines inside a code or math fence are the fence's text.
 */

import { startsComment } from '../format/comment-mark'
import { fenceCloses, fenceOpen } from './markdown/markdown'

const OPEN = /^\[\[[ \t]*\r?$/
const CLOSE = /^\]\][ \t]*\r?$/

/** The fence a line opens or closes, given the one open before it. */
function fenceAfter(line: string, open: string | null): string | null {
  const math = line.trim() === '$$'
  if (open) return (open === '$$' ? math : fenceCloses(line, open)) ? null : open
  if (math) return '$$'
  return fenceOpen(line)?.mark ?? null
}

/** The structural indent of a block: up to two spaces that every written line starts with. */
function indentOf(lines: readonly string[]): number {
  let indent = 2
  for (const line of lines) {
    if (line.trim() === '') continue
    indent = Math.min(indent, /^ {0,2}/.exec(line)?.[0].length ?? 0)
  }
  return indent
}

/** A line of a notes body, at its place in the body; its text keeps a trailing `\r`. */
interface NoteLine {
  from: number
  to: number
  text: string
}

/** A stretch of a notes body: lines to read, or an unspoken block with its delimiter lines. */
export interface NotePart {
  aside: boolean
  /** The lines between the delimiters, or the spoken lines, as written. */
  lines: NoteLine[]
  /** The block's structural indent, which is not part of its Markdown; 0 for spoken lines. */
  indent: number
  /** The `[[` line, and the `]]` line unless the block runs to the end of the notes. */
  open?: NoteLine
  close?: NoteLine
}

/** A notes body in reading order, each part with its lines' places (LANG-004). */
export function noteParts(body: string): NotePart[] {
  const parts: NotePart[] = []
  let spoken: NoteLine[] = []
  let aside: NotePart | undefined
  let fence: string | null = null
  const flushSpoken = () => {
    if (spoken.length) parts.push({ aside: false, lines: spoken, indent: 0 })
    spoken = []
  }
  const closeAside = (block: NotePart) => {
    block.indent = indentOf(block.lines.map((line) => line.text.replace(/\r$/, '')))
    parts.push(block)
  }
  let from = 0
  for (const text of body.split('\n')) {
    const line = { from, to: from + text.length, text }
    from = line.to + 1
    if (aside) {
      if (!fence && CLOSE.test(text)) {
        aside.close = line
        closeAside(aside)
        aside = undefined
        continue
      }
      // Inside the block, its fences are read past the structural indent.
      fence = fenceAfter(text.replace(/^ {1,2}/, ''), fence)
      aside.lines.push(line)
      continue
    }
    if (!fence && OPEN.test(text)) {
      flushSpoken()
      aside = { aside: true, lines: [], indent: 0, open: line }
      continue
    }
    fence = fenceAfter(text, fence)
    spoken.push(line)
  }
  if (aside) closeAside(aside)
  flushSpoken()
  return parts
}

/** A line of an unspoken block without its structural indent; a blank line, without its spaces. */
export const asideText = (line: string, indent: number): string =>
  line.trim() === '' ? line.trimEnd() : line.slice(indent)

/** What a line of notes is: inside a code or math fence, a comment, or text. */
export type NoteLineKind = 'fence' | 'comment' | 'text'

/** Each line's kind, in order, with the fences opened and closed along the way. */
export function noteLineKinds(lines: readonly string[]): NoteLineKind[] {
  let fence: string | null = null
  return lines.map((line) => {
    const before = fence
    fence = fenceAfter(line, fence)
    if (before || fence) return 'fence'
    return startsComment(line) ? 'comment' : 'text'
  })
}
