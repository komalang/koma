/** A table in a box's text, as GFM reads one (TBL-001). */

import { cellContent, rowCells, rowPipes } from '../../semantics/tables/table-row'
import { type Node, node, word } from '../../tree'
import { fenceOpen, LIST } from './markdown-block-marks'
import { parseInline } from './markdown-inline'
import type { Underscores } from './markdown-marks'

/** Each delimiter cell is dashes with an optional colon at either end (TBL-006). */
const DELIMITER_CELL = /^:?-+:?$/

/**
 * Whether a table starts at line `i`, as GFM and the Markdown reader find one: a row with a pipe
 * that parts its cells, then a delimiter row with as many cells.
 */
export function tableAt(lines: readonly string[], i: number): boolean {
  const head = (lines[i] ?? '').trim()
  const delimiter = rowCells((lines[i + 1] ?? '').trim())
  return (
    rowPipes(head).length > 0 &&
    delimiter.every((cell) => DELIMITER_CELL.test(cell.text.trim())) &&
    rowCells(head).length === delimiter.length
  )
}

/** Whether a table's rows go on at `line`: up to a blank line or the start of another block. */
export function rowGoesOn(line: string): boolean {
  const t = line.trim()
  return (
    t !== '' &&
    !fenceOpen(line) &&
    !t.startsWith('$$') &&
    !/^#{1,6}(\s|$)/.test(t) &&
    !t.startsWith('>') &&
    !LIST.test(line)
  )
}

/** Each column's alignment, from a delimiter row such as `| :-- | :-: | --: |` (TBL-001). */
function alignments(line: string): (string | undefined)[] {
  return cellsOf(line).map((cell) => {
    const left = cell.startsWith(':')
    const right = cell.endsWith(':')
    return left && right ? 'center' : right ? 'right' : left ? 'left' : undefined
  })
}

const cellsOf = (row: string) => rowCells(row.trim()).map((cell) => cell.text.trim())

/**
 * A table as Markdown reads it: the row above the delimiter row is the head, cells take their
 * column's alignment, and every row has a cell for every column.
 */
export function table(
  lines: readonly { written: string; from: number | undefined }[],
  underscores: Underscores,
): Node {
  const align = alignments(lines[1]?.written ?? '')
  // The head sets the number of columns; a row's cells past them are dropped, missing ones empty.
  const rows = lines.filter((_, k) => k !== 1)
  const count = align.length
  return node(
    'table',
    [],
    rows.map(({ written, from }, k) => {
      const head = k === 0
      const tag = head ? 'th' : 'td'
      const out: Node[] = []
      const lead = written.length - written.trimStart().length
      const cells = rowCells(written.trim())
      for (let column = 0; column < count; column++) {
        const side = align[column]
        const cell = cells[column]
        const value = cell?.text.trim() ?? ''
        const offset = cell ? lead + cell.at + cell.text.indexOf(value) : 0
        out.push(
          node(
            tag,
            side ? [['align', word(side)]] : [],
            cellContent(
              parseInline(
                value,
                undefined,
                (from ?? 0) + offset,
                [],
                from !== undefined,
                true,
                underscores,
              ),
            ),
          ),
        )
      }
      return node('tr', head ? [['head', word('true')]] : [], out)
    }),
  )
}
