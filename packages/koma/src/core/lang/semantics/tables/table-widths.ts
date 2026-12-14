import { ratioOf } from '../../parser/value-kinds'
import { isNode, type Node, text } from '../../tree'

/**
 * A table's column widths written as ratios (TBL-007): `[table widths="1 3 2": …]` gives the
 * first column one part, the second three and the third two, of the table's width.
 */

/** The ratios in a `widths=` value, or undefined unless each is a positive number. */
export function readTableWidths(value: string | undefined): number[] | undefined {
  if (value === undefined) return undefined
  const parts = value.trim().split(/\s+/)
  if (!parts[0]) return undefined
  const widths = parts.map((part) => ratioOf(part) ?? Number.NaN)
  return widths.every((width) => Number.isFinite(width)) ? widths : undefined
}

/**
 * Each column's share of the table's width, or undefined when the ratios are not readable or
 * do not name every column once: such a table keeps its measured widths (TBL-002).
 */
export function tableWidthShares(value: string | undefined, columns: number): number[] | undefined {
  const widths = readTableWidths(value)
  if (!widths || widths.length !== columns) return undefined
  const total = widths.reduce((sum, width) => sum + width, 0)
  return widths.map((width) => width / total)
}

/** How a list of ratios is written back: the shortest decimal for each, one space apart. */
export function writeTableWidths(widths: readonly number[]): string {
  return widths.map((width) => String(Number(width.toFixed(2)))).join(' ')
}

/** How a list of ratios is written as a Koma value list (LANG-037). */
export function writeTableWidthList(widths: readonly number[]): string {
  return `(${widths.map((width) => String(Number(width.toFixed(2)))).join(', ')})`
}

/**
 * What a `[table]` holds (TBL-007): the Markdown table it wraps when it has no `src`, the
 * paragraph written before that table, its caption, drawn over the table, and the paragraphs
 * written after it, the table's notes, drawn under it. A `[table src=…]` has no Markdown table:
 * its body's first block is its caption and the rest are its notes. Undefined for an element that
 * is not a table, or a `[table]` with no `src` whose body is anything else: two paragraphs before
 * the table, two tables, or a block other than a paragraph beside it.
 */
export interface TableParts {
  table?: Node
  caption?: Node
  notes: Node[]
}

export function tableParts(element: Node): TableParts | undefined {
  if (text(element, 'name') !== 'table') return undefined
  const kept = element.children.filter((child) => typeof child !== 'string' || child.trim())
  const written = kept.filter(isNode)
  if (written.length !== kept.length) return undefined
  if (text(element, 'src') !== undefined) {
    if (written.some((child) => child.head === 'table')) return undefined
    const [caption, ...notes] = written
    return { ...(caption ? { caption } : {}), notes }
  }
  const at = written.findIndex((child) => child.head === 'table')
  const table = written[at]
  if (!table || at > 1) return undefined
  const before = written.slice(0, at)
  const after = written.slice(at + 1)
  if (![...before, ...after].every((child) => child.head === 'p')) return undefined
  return { table, ...(before[0] ? { caption: before[0] } : {}), notes: after }
}

/**
 * The Markdown table a `[table]` with no `src` wraps (TBL-007): to give it `widths=`, a caption
 * over it and notes under it. Undefined for any other `[table]`.
 */
export function wrappedTable(element: Node): Node | undefined {
  if (text(element, 'src') !== undefined) return undefined
  return tableParts(element)?.table
}

/** The number of columns a Markdown table draws: its widest row. */
export function tableColumns(table: Node): number {
  return Math.max(
    0,
    ...table.children.filter(isNode).map((row) => row.children.filter(isNode).length),
  )
}

/**
 * The text that wraps the Markdown table at `from`…`to` of `source` in a `[table]` whose tag is
 * `tag` (`table widths="1 3"`, `table .grid`), in the written form of an element with attributes
 * and content (LANG-019): the tag on the table's first line, the table two spaces further in,
 * the closing `]` at the table's indent. `from` is where the table's first row starts, `to` where
 * its range ends. The change starts at the line's start, so the indent before the table is kept.
 * Undefined for a table that does not start its line. `table` is where the table starts after it.
 */
export function wrapTableText(
  source: string,
  from: number,
  to: number,
  tag: string,
): { from: number; to: number; insert: string; table: number } | undefined {
  const lineStart = source.lastIndexOf('\n', from - 1) + 1
  const indent = source.slice(lineStart, from)
  if (/\S/.test(indent)) return undefined
  const table = source.slice(from, to)
  // The table's range may end with its last line's end, or only its CR.
  const trailing = /\r?\n$|\r$/.exec(table)?.[0] ?? ''
  const body = table.slice(0, table.length - trailing.length)
  const eol = table.includes('\r\n') ? '\r\n' : '\n'
  const opened = `${indent}[${tag}:${eol}`
  const lines = body
    .split('\n')
    .map((line, index) => (index === 0 ? `${indent}  ${line}` : `  ${line}`))
  return {
    from: lineStart,
    to,
    insert: `${opened}${lines.join('\n')}${eol}${indent}]${trailing}`,
    table: lineStart + opened.length + indent.length + 2,
  }
}
