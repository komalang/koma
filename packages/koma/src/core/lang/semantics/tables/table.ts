/**
 * Tables brought in from spreadsheets (TBL-003): the cells become a
 * Markdown table, the first row its header, and a column of numbers is
 * aligned right. One row or one column is not a table, so it stays text.
 */

const NUMBER = /^[-+]?(?:\d[\d,]*\.?\d*|\.\d+)(?:e[-+]?\d+)?%?$/i

const cellText = (cell: string) =>
  cell
    .trim()
    .replace(/\|/g, '\\|')
    .replace(/\s*\n\s*/g, ' ')

/** `rows` as a Markdown table; undefined unless there are two rows and two columns. */
export function tableFromCells(rows: readonly (readonly string[])[]): string | undefined {
  const width = Math.max(0, ...rows.map((row) => row.length))
  if (rows.length < 2 || width < 2) return undefined
  const cells = rows.map((row) => Array.from({ length: width }, (_, at) => cellText(row[at] ?? '')))
  const [header = [], ...body] = cells
  const numeric = (column: number) =>
    body.some((row) => row[column] !== '') &&
    body.every((row) => row[column] === '' || NUMBER.test(row[column] ?? ''))
  const line = (row: string[]) => `| ${row.join(' | ')} |`
  const delimiter = `| ${header.map((_, column) => (numeric(column) ? '--:' : '---')).join(' | ')} |`
  return `${[line(header), delimiter, ...body.map(line)].join('\n')}\n`
}

/** Tab-separated text, as spreadsheets copy it, as a Markdown table; undefined if it is not one. */
export function tableFromTsv(text: string): string | undefined {
  if (!text.includes('\t')) return undefined
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n')
  return tableFromCells(lines.map((line) => line.split('\t')))
}
