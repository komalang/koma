/**
 * Table column widths (TBL-002): columns start equal, and each gets at least the width of its
 * longest unbreakable run. A column that needs more borrows equally from the columns with width
 * to spare. When the longest runs of all columns do not fit the table, the columns stay equal.
 * A theme that sets header cell widths keeps them.
 */

/** Marks the column group this module writes, so a later pass can replace it. */
const MARK = 'data-koma-columns'

/** Makes the table as narrow as its words allow, with words kept whole, to read each column's minimum. */
const MEASURING = 'koma-table-measure'

/**
 * Marks a table whose longest words together do not fit it, so its columns stay equal: there a
 * digit run (`digit-dash.ts`) may break, as any word may, rather than run out of its cell.
 */
const TIGHT = 'data-koma-columns-tight'

/**
 * Widths for `mins.length` columns sharing `total`, or `undefined` when they stay equal: every
 * column fits its equal share, or the minimums together do not fit. A column is never below its
 * minimum, and the columns lending width give the same amount until they reach their own minimum.
 */
export function allocateColumns(total: number, mins: readonly number[]): number[] | undefined {
  const count = mins.length
  if (count < 2 || !(total > 0)) return undefined
  const equal = total / count
  if (mins.every((min) => min <= equal)) return undefined
  if (mins.reduce((sum, min) => sum + min, 0) > total) return undefined
  const widths = mins.map((min) => Math.max(min, equal))
  let deficit = widths.reduce((sum, width) => sum + width, 0) - total
  // Lenders are the columns at their equal share; each gives the same, up to its spare width.
  let lenders = mins.flatMap((min, index) => (min < equal ? [index] : []))
  while (deficit > 1e-9 && lenders.length) {
    const share = deficit / lenders.length
    const next: number[] = []
    for (const index of lenders) {
      const spare = (widths[index] ?? 0) - (mins[index] ?? 0)
      const given = Math.min(share, spare)
      widths[index] = (widths[index] ?? 0) - given
      deficit -= given
      if (spare > share) next.push(index)
    }
    lenders = next
  }
  return widths
}

/** The table's first-row cells, when every one spans a single column. */
function firstRowCells(table: HTMLTableElement) {
  const cells = [...(table.rows[0]?.cells ?? [])]
  return cells.length > 1 && cells.every((cell) => cell.colSpan === 1) ? cells : undefined
}

/** A minimum is kept this far clear of its words, so rounding where cells meet never wraps one. */
const SLACK = 1

/**
 * An element's width below the pixel, in the page's own units (a page may be drawn scaled).
 * Without boxes (jsdom), the whole-pixel width is what there is.
 */
function widthOf(element: HTMLElement, scale: number) {
  const width = element.getBoundingClientRect().width
  return width > 0 ? width * scale : element.offsetWidth
}

/** Each column's narrowest width that keeps its words whole, with the cells' padding and rules. */
function minimumWidths(table: HTMLTableElement, count: number, scale: number) {
  table.classList.add(MEASURING)
  try {
    const mins = new Array<number>(count).fill(0)
    for (const row of table.rows)
      for (const [index, cell] of [...row.cells].entries())
        if (index < count) mins[index] = Math.max(mins[index] ?? 0, widthOf(cell, scale) + SLACK)
    return mins
  } finally {
    table.classList.remove(MEASURING)
    if (!table.classList.length) table.removeAttribute('class')
  }
}

/**
 * The column widths for a table as drawn, as shares of its width, or `undefined` to leave it as
 * styled. Measured on every pass, since the faces may have loaded after the last one.
 */
function columnsOf(table: HTMLTableElement, cells: HTMLTableCellElement[]) {
  const drawn = table.getBoundingClientRect().width
  const scale = drawn > 0 ? table.offsetWidth / drawn : 1
  const widths = cells.map((cell) => widthOf(cell, scale))
  const total = widths.reduce((sum, width) => sum + width, 0)
  // Equal shares differ by a pixel at most; anything else is a width the theme gave a header cell.
  if (!total || Math.max(...widths) - Math.min(...widths) > 1) return undefined
  const mins = minimumWidths(table, cells.length, scale)
  if (mins.reduce((sum, min) => sum + min, 0) > total) table.setAttribute(TIGHT, '')
  return allocateColumns(total, mins)?.map((width) => width / total)
}

/**
 * Marks a table whose columns the file gives with `widths=` (TBL-007): they are drawn as written
 * and not measured.
 */
export const WRITTEN_WIDTHS = 'data-koma-widths'

/** A column group giving each column its share of the table's width, as written (TBL-007). */
export function columnGroup(shares: readonly number[]): string {
  const columns = shares.map((share) => `<col style="width:${(share * 100).toFixed(4)}%">`)
  return `<colgroup>${columns.join('')}</colgroup>`
}

/**
 * A drawn Markdown table with the written shares as its column group, marked so it is not
 * measured (TBL-007). A Markdown table has no caption, so the group comes first.
 */
export function withColumnGroup(html: string, shares: readonly number[]): string {
  return html.replace(
    /<table\b([^>]*)>/,
    (_, attributes: string) => `<table${attributes} ${WRITTEN_WIDTHS}="">${columnGroup(shares)}`,
  )
}

/** Gives one drawn table its column widths (TBL-002). */
export function fitTableColumns(table: HTMLTableElement) {
  // Widths the file writes are drawn as written (TBL-007).
  if (table.hasAttribute(WRITTEN_WIDTHS)) return
  table.querySelector(`:scope > colgroup[${MARK}]`)?.remove()
  table.removeAttribute(TIGHT)
  const cells = firstRowCells(table)
  if (!cells) return
  const shares = columnsOf(table, cells)
  if (!shares) return
  const group = table.ownerDocument.createElement('colgroup')
  group.setAttribute(MARK, '')
  for (const share of shares) {
    const column = table.ownerDocument.createElement('col')
    column.style.width = `${(share * 100).toFixed(4)}%`
    group.append(column)
  }
  if (table.caption) table.caption.after(group)
  else table.prepend(group)
}

/** Gives every drawn table under `root` whose nearest fitted slot or box is `owner` its widths. */
export function fitTablesIn(root: ParentNode, owner: Element | null) {
  for (const table of root.querySelectorAll<HTMLTableElement>('.slide table'))
    if ((table.parentElement?.closest('.slide .slot, .slide .box.koma') ?? null) === owner)
      fitTableColumns(table)
}

/**
 * For the HTML file, which is not drawn when it is written: draws a copy of its pages, with the
 * app's styles and faces, so their tables take column widths (TBL-002), and gives each table of
 * the output its copy's widths.
 */
export function layOutTables(content: DocumentFragment, page: { width: number; height: number }) {
  const tables = [...content.querySelectorAll<HTMLTableElement>('.slide table')]
  if (!tables.length) return
  const host = document.createElement('div')
  host.inert = true
  host.setAttribute('aria-hidden', 'true')
  host.style.cssText = `position:fixed;left:-100000px;top:0;--page-width:${page.width}px;--page-height:${page.height}px;`
  host.append(content.cloneNode(true))
  document.body.append(host)
  try {
    fitTablesIn(host, null)
    for (const owner of host.querySelectorAll('.slide .slot, .slide .box.koma'))
      fitTablesIn(owner, owner)
    const drawn = [...host.querySelectorAll<HTMLTableElement>('.slide table')]
    for (const [index, table] of tables.entries()) {
      const group = drawn[index]?.querySelector(':scope > colgroup[data-koma-columns]')
      if (!group) continue
      const copy = group.cloneNode(true)
      if (table.caption) table.caption.after(copy)
      else table.prepend(copy)
    }
  } finally {
    host.remove()
  }
}
