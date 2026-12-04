/**
 * The blank lines in a `[table]` (TBL-007): one empty line between its caption and its table,
 * and one between its table and its notes, as the formatter writes them (LANG-019).
 */

import type { TextChange } from '../../text'
import { isElement, type Node, walk } from '../../tree'
import { tableParts } from './table-widths'

const lineStart = (src: string, at: number) =>
  Math.max(src.lastIndexOf('\n', at - 1), src.lastIndexOf('\r', at - 1)) + 1

/** Where a block's last line ends, before its line break. */
function blockEnd(src: string, node: Node): number {
  let end = node.at?.to ?? 0
  while (end > (node.at?.from ?? 0) && /[\r\n]/.test(src[end - 1] ?? '')) end--
  return end
}

/** The changes that leave one empty line between a table's caption, table and notes. */
export function tableSpacing(
  src: string,
  root: Node,
  range?: { from: number; to: number },
): TextChange[] {
  const changes: TextChange[] = []
  const gap = (before: Node, after: Node) => {
    if (!before.at || !after.at) return
    const from = blockEnd(src, before)
    const to = lineStart(src, after.at.from)
    const between = src.slice(from, to)
    // Only line breaks and blank lines lie between, or it is not the formatter's to change.
    if (to <= from || /\S/.test(between)) return
    const eol = between.startsWith('\r\n') ? '\r\n' : (between[0] ?? '\n')
    const insert = eol + eol
    if (between !== insert) changes.push({ from, to, insert })
  }
  walk(root, (n) => {
    if (!isElement(n) || !n.src) return
    if (range && (n.src.to < range.from || n.src.from > range.to)) return
    const parts = tableParts(n)
    if (!parts?.table) return
    if (parts.caption) gap(parts.caption, parts.table)
    const [note] = parts.notes
    if (note) gap(parts.table, note)
  })
  return changes
}
