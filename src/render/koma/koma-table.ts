/** A `[table]` element's table, caption and notes (TBL-007, TBL-008). */

import {
  tableColumns,
  tableParts,
  tableWidthShares,
} from '../../core/lang/semantics/tables/table-widths'
import { type Node, text } from '../../core/lang/tree'
import { csvPath } from '../../core/model/resources/table-resources'
import type { RenderContext } from '../context'
import { renderCsvTable } from '../csv-table'
import { escapeHtml } from '../html'
import { withColumnGroup } from '../table-columns'

/**
 * The CSV is a separate, read-only resource; the body's first block is its caption, drawn over
 * the table, and the rest are its notes, drawn under it. A `[table]` with no source may wrap one
 * Markdown table, drawn as written, to give it `widths=`, a paragraph before it as its caption
 * and paragraphs after it as its notes (TBL-007).
 */
export function tableContent(
  k: Node,
  drawn: string,
  pieces: ReadonlyMap<Node, string>,
  cx: RenderContext,
): string {
  const parts = tableParts(k)
  const piece = (node: Node | undefined) => (node ? (pieces.get(node) ?? '') : '')
  const caption = piece(parts?.caption)
  const notes = parts?.notes.length
    ? `<div class="koma-table-notes">${parts.notes.map(piece).join('')}</div>`
    : ''
  const wrapped = parts?.table && text(k, 'src') === undefined ? parts.table : undefined
  // With `row-heads`, each body row's first cell heads its row (TBL-008).
  const rowHeads = (text(k, 'class') ?? '').split(/\s+/).includes('row-heads')
  if (wrapped) {
    const shares = tableWidthShares(text(k, 'widths'), tableColumns(wrapped))
    const drawnTable = rowHeads ? withRowHeads(piece(wrapped)) : piece(wrapped)
    const table = shares ? withColumnGroup(drawnTable, shares) : drawnTable
    return `${withCaption(table, caption)}${notes}`
  }
  const source = text(k, 'src')
  if (!source || !parts)
    return `${drawn}<p class="koma-table-error" role="status">A table element requires a CSV or TSV source</p>`
  const path = csvPath(source)
  const table = path ? cx.tables?.get(path) : undefined
  if (!table || table.error !== undefined)
    return `${drawn}<p class="koma-table-error" role="status">${escapeHtml(source)}: CSV unavailable</p>`
  const shares = tableWidthShares(text(k, 'widths'), table.headers.length)
  const csv = renderCsvTable(table, caption, shares)
  return `${rowHeads ? withRowHeads(csv) : csv}${notes}`
}

/**
 * The table with each body row's first cell a header of its row, `<th scope="row">`, so a screen
 * reader names the row by it (TBL-008). Its marks (row, column, alignment) stay as they were.
 */
function withRowHeads(table: string): string {
  return table.replace(
    /<tbody>([\s\S]*)<\/tbody>/,
    (_, body: string) =>
      `<tbody>${body.replace(/<tr><td\b([^>]*)>([\s\S]*?)<\/td>/g, '<tr><th scope="row"$1>$2</th>')}</tbody>`,
  )
}

/** The table drawn with its caption as its first child, over its columns and rows (TBL-007). */
function withCaption(table: string, caption: string): string {
  if (!caption) return table
  return table.replace(/<table\b[^>]*>/, (open) => `${open}<caption>${caption}</caption>`)
}
