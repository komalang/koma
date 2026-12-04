import type { CsvTableResult } from '../core/lang/semantics/charts/csv'
import { escapeHtml } from './html'
import { columnGroup, WRITTEN_WIDTHS } from './table-columns'
import { keepDigitRuns } from './text/digit-dash'

/**
 * A cell's text as HTML, a dash between digits kept from breaking (TBL-002). A line break inside
 * a quoted field breaks the line in the cell, as `<br>` does in a Markdown cell (TBL-007).
 */
const cellHtml = (cell: string) =>
  cell
    .split(/\r\n|\r|\n/)
    .map((line) => keepDigitRuns(escapeHtml(line)))
    .join('<br>')

/**
 * `caption` is HTML already produced by Koma's normal, sanitized Markdown renderer. `shares`
 * are the columns' widths the file writes with `widths=`, as shares of the table (TBL-007).
 */
export function renderCsvTable(
  table: Extract<CsvTableResult, { headers: string[] }>,
  caption: string,
  shares?: readonly number[],
): string {
  const header = table.headers.map((cell) => `<th scope="col">${cellHtml(cell)}</th>`).join('')
  const rows = table.rows
    .map((row) => `<tr>${row.map((cell) => `<td>${cellHtml(cell)}</td>`).join('')}</tr>`)
    .join('')
  const written = shares ? ` ${WRITTEN_WIDTHS}=""` : ''
  const columns = shares ? columnGroup(shares) : ''
  return `<table class="koma-csv-table"${written}>${caption ? `<caption>${caption}</caption>` : ''}${columns}<thead><tr>${header}</tr></thead><tbody>${rows}</tbody></table>`
}
