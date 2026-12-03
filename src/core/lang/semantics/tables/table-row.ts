/**
 * How a table row parts into cells, as GFM reads it (section 4.10): every `|` parts cells but
 * one escaped with a backslash, in code spans too, and the pipes at the row's two ends are
 * optional. The Koma text reader, its tagger and the cell editor all split rows here, so they
 * see the same cells as the Markdown reader (TBL-001, TBL-006).
 */
import type { Child } from '../../tree'

/** Where the pipes that part `row`'s cells are: each `|` not escaped by a backslash. */
export function rowPipes(row: string): number[] {
  const found: number[] = []
  for (let at = 0; at < row.length; at++) {
    const char = row[at]
    if (char === '\\') at++
    else if (char === '|') found.push(at)
  }
  return found
}

export interface RowCells {
  /** Each cell as written, blanks included, with where it starts in the row. */
  cells: { text: string; at: number }[]
  /** Where the row's opening and closing pipes are, when it is written with them. */
  open?: number
  close?: number
}

/** `row` parted into its cells, without the pipes at its two ends. */
export function rowParts(row: string): RowCells {
  const pipes = rowPipes(row)
  const first = pipes[0]
  const last = pipes.at(-1)
  const open = first !== undefined && row.slice(0, first).trim() === '' ? first : undefined
  const close =
    last !== undefined && last !== open && row.slice(last + 1).trim() === '' ? last : undefined
  const edges = [open ?? -1, ...pipes.filter((p) => p !== open && p !== close), close ?? row.length]
  const cells: { text: string; at: number }[] = []
  for (let k = 0; k + 1 < edges.length; k++) {
    const at = (edges[k] as number) + 1
    cells.push({ text: row.slice(at, edges[k + 1]), at })
  }
  return {
    cells,
    ...(open === undefined ? {} : { open }),
    ...(close === undefined ? {} : { close }),
  }
}

/** `row`'s cells as written, each with where it starts in the row. */
export const rowCells = (row: string) => rowParts(row).cells

/**
 * A cell's content with its code as GFM reads it (4.10): the `\` of a `\|` comes out before the
 * cell is read, so a pipe written in a cell's code is drawn `|`. TeX keeps `\|`, which it draws
 * as a double bar.
 */
export function cellContent(children: Child[]): Child[] {
  return children.map((child) =>
    typeof child === 'string'
      ? child
      : child.head === 'code'
        ? {
            ...child,
            children: child.children.map((c) =>
              typeof c === 'string' ? c.replaceAll('\\|', '|') : c,
            ),
          }
        : child.head === 'math'
          ? child
          : { ...child, children: cellContent(child.children) },
  )
}
