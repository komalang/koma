/** Structural indentation of komas in moved, copied or removed source (LANG-004). */

import { payloadMargin } from '../ast/payload'
import { scanLines } from './line-scan'

/** Include only a structural line's whitespace prefix when moving/removing its contents. */
export function structureStart(text: string, from: number): number {
  const start = text.lastIndexOf('\n', from - 1) + 1
  return /^[ \t]*$/.test(text.slice(start, from)) ? start : from
}

/** Structural depth is from the canonical scanner, never inferred from payload whitespace. */
export function structureDepth(text: string, at: number): number {
  let depth = 0
  for (const line of scanLines(text, 'page').lines) {
    if (line.kind === 'page') depth = 0
    if (line.kind === 'close') depth--
    if ('bracket' in line && line.bracket === at) return depth
    if (line.kind === 'open') depth++
  }
  return 0
}

/** Rebase structural prefixes in a moved/copied subtree; normalized payload bytes stay. */
export function structureFragment(
  text: string,
  from: number,
  to: number,
  targetDepth = 0,
): string | undefined {
  const delta = targetDepth - structureDepth(text, from)
  const written = rebaseStructure(text, from, to, delta)
  const signature = (source: string, start: number, end: number) =>
    scanLines(source, 'page')
      .lines.filter((line) => 'bracket' in line && line.bracket >= start && line.bracket < end)
      .map((line) => line.kind)
      .join(',')
  // Test the destination context without changing payload to escape newly reserved indentation.
  const prefix = '[box:\n'.repeat(targetDepth)
  const wrapped = `${prefix + written}\n${']\n'.repeat(targetDepth)}`
  return signature(text, from, to) ===
    signature(wrapped, prefix.length, prefix.length + written.length)
    ? written
    : undefined
}

export function rebaseStructure(text: string, from: number, to: number, delta: number): string {
  let written = text.slice(from, to)
  const edits: { from: number; to: number; insert: string }[] = []
  let depth = 0
  for (const line of scanLines(text, 'page').lines) {
    if (line.kind === 'close' && !line.inline) depth = Math.max(0, depth - 1)
    if (line.kind === 'page') depth = 0
    if (line.kind === 'open') depth++
    if (
      'bracket' in line &&
      !(line.kind === 'close' && line.inline) &&
      line.bracket >= from &&
      line.bracket < to
    ) {
      const indent = line.bracket - line.from
      const level = line.kind === 'open' ? depth - 1 : depth
      const next = Math.max(0, level + delta) * 2
      if (indent !== next || from > line.from)
        edits.push({
          from: Math.max(line.from, from) - from,
          to: line.bracket - from,
          insert: ' '.repeat(next),
        })
    } else if (
      (line.kind === 'text' ||
        line.kind === 'comment' ||
        line.kind === 'fenced' ||
        line.kind === 'attribute-line' ||
        (line.kind === 'close' && line.inline)) &&
      line.from >= from &&
      line.to <= to &&
      line.text.replace(/\r$/, '') !== '' &&
      depth > 0
    ) {
      const margin = payloadMargin(line.text, depth)
      const next = Math.max(0, depth + delta) * 2
      if (margin !== next)
        edits.push({
          from: line.from - from,
          to: line.from + margin - from,
          insert: ' '.repeat(next),
        })
    }
    if (line.kind === 'close' && line.inline) depth = Math.max(0, depth - 1)
  }
  for (const edit of edits.reverse())
    written = written.slice(0, edit.from) + edit.insert + written.slice(edit.to)
  return written
}
