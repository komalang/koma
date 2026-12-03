/** Presenter notes between `"""` marks: where a block ends, and keeping edits inside it (LANG-003). */

import type { At, Line, NoteBlock } from './line-kinds'
import { fenceCloses, fenceOpen } from './markdown/markdown'
import { PAGE_RULE } from './scoped-fences'

const PAGE = PAGE_RULE
const NOTE_CLOSE = /^"""[ \t]*\r?$/
export const NOTE_RULE = /^"""(?:[ \t]+[^\n]*)?\r?$/

/**
 * Protect a complete Markdown fence in notes. After a possible note closer, a bare page
 * boundary wins: never borrow a fence from the next page to complete an unfinished draft.
 */
function noteFenceEnd(lines: readonly string[], start: number, mark: string): number {
  let closerSeen = false
  for (let k = start + 1; k < lines.length; k++) {
    const line = lines[k] ?? ''
    if (closerSeen && PAGE.test(line)) return -1
    if (mark === '$$' ? line.trim() === '$$' : fenceCloses(line, mark)) return k
    if (NOTE_CLOSE.test(line)) closerSeen = true
  }
  return -1
}

/** A notes-pane edit must never turn its words into a page or a closing delimiter. */
export function escapeNoteBoundaries(source: string): string {
  const lines = source.split('\n')
  let fenceEnd = -1
  return lines
    .map((line, index) => {
      // A column-0 page marker ends the page even inside a fence (LANG-003).
      if (index <= fenceEnd) return PAGE.test(line) ? `\\${line}` : line
      const code = fenceOpen(line)
      if (code || line.trim() === '$$') fenceEnd = noteFenceEnd(lines, index, code?.mark ?? '$$')
      return index > fenceEnd && (NOTE_CLOSE.test(line) || PAGE.test(line)) ? `\\${line}` : line
    })
    .join('\n')
}

/** The notes opened at line `i`, pushed as what they are; returns their last line. */
export function noteLines(
  texts: readonly string[],
  at: readonly At[],
  src: string,
  i: number,
  lines: Line[],
): number {
  const line = at[i] as At
  let end = i + 1
  let closed = false
  let localFence: string | null = null
  let firstPage = -1
  for (; end < texts.length; end++) {
    const t = texts[end] ?? ''
    if (PAGE.test(t)) {
      firstPage = end
      break
    }
    if (localFence) {
      if (localFence === '$$' ? t.trim() === '$$' : fenceCloses(t, localFence)) localFence = null
      continue
    }
    const f = fenceOpen(t)
    if (f || t.trim() === '$$') {
      const mark = f?.mark ?? '$$'
      if (noteFenceEnd(texts, end, mark) >= 0) localFence = mark
      continue
    }
    if (NOTE_CLOSE.test(t)) {
      closed = true
      break
    }
  }
  if (!closed && firstPage >= 0) end = firstPage
  const bodyFrom = Math.min(line.to + 1, src.length)
  const boundary = at[end]?.from ?? src.length
  let bodyTo = boundary
  if (bodyTo > bodyFrom && src[bodyTo - 1] === '\n') bodyTo--
  if (bodyTo > bodyFrom && src[bodyTo - 1] === '\r') bodyTo--
  const last = closed ? end : end - 1
  const block: NoteBlock = {
    from: line.from,
    to: closed
      ? (at[end]?.to ?? src.length) - ((texts[end] ?? '').endsWith('\r') ? 1 : 0)
      : boundary,
    body: { from: bodyFrom, to: Math.max(bodyFrom, bodyTo) },
    closed,
  }
  for (let k = i; k <= last; k++)
    lines.push({
      ...(at[k] as At),
      kind: 'notes',
      edge: k === i ? 'open' : closed && k === end ? 'close' : 'body',
      ...(k === i ? { block } : {}),
    })
  return last
}
