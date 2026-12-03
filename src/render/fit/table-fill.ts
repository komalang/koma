/**
 * A `[table]` with a written height fills it (TBL-010): its caption, header row and notes keep
 * their own height, and its body rows share what is left evenly, none below its own height. A
 * table without a written height keeps its natural height. The rows are given their heights in
 * the drawing, so the canvas, presenting, HTML, PDF and PowerPoint (which reads each row's height)
 * draw the same rows.
 */

import { type Roots, rootsOf, within } from './roots'

/** Marks a `[table]` whose height is written, so its table fills it (koma-marks.ts). */
export const TABLE_FILL = 'data-table-fill'

/** Marks a row this module gave a height, so the next pass takes it back first. */
const FILLED_ROW = 'data-fill-row'

const FILLS = `.slide .koma[data-tag="table"][${TABLE_FILL}]`

/**
 * The heights of rows whose own heights are `natural` sharing `total`: each takes the same height,
 * except a row taller than that, which keeps its own while the others share the rest. When the
 * rows need more than `total`, each keeps its own.
 */
export function shareRows(total: number, natural: readonly number[]): number[] {
  const sum = natural.reduce((all, height) => all + height, 0)
  if (!natural.length || !(total > sum)) return [...natural]
  // The rows taller than an even share keep their height; the rest share what those leave.
  let kept = new Set<number>()
  for (;;) {
    const left = total - [...kept].reduce((all, index) => all + (natural[index] ?? 0), 0)
    const share = left / (natural.length - kept.size)
    const taller = natural.flatMap((height, index) =>
      !kept.has(index) && height > share ? [index] : [],
    )
    if (!taller.length) return natural.map((height, index) => (kept.has(index) ? height : share))
    kept = new Set([...kept, ...taller])
  }
}

/** Takes back the heights this module gave the rows under `root`, so they are measured as drawn. */
export function clearTableFill(root: Roots) {
  for (const row of within(root, `tr[${FILLED_ROW}]`)) {
    row.style.removeProperty('height')
    if (!row.getAttribute('style')) row.removeAttribute('style')
    row.removeAttribute(FILLED_ROW)
  }
}

/** The element's drawn size over its layout size, as the page may be drawn scaled. */
function scaleOf(element: HTMLElement) {
  const drawn = element.getBoundingClientRect().height
  return drawn > 0 ? element.offsetHeight / drawn : 1
}

/** How far the bottom of the element's content stands above the bottom of its content box. */
function roomUnder(element: HTMLElement) {
  const last = [...element.children]
    .filter(
      (child): child is HTMLElement =>
        child instanceof HTMLElement && getComputedStyle(child).position !== 'absolute',
    )
    .at(-1)
  if (!last) return 0
  const scale = scaleOf(element)
  const style = getComputedStyle(element)
  const box = element.getBoundingClientRect()
  // The last block's margin, the gap a table keeps from what follows, is not drawn inside the
  // box, and fitting does not count it either (LYT-017).
  const bottom = (last.getBoundingClientRect().bottom - box.top) * scale
  const contentBottom =
    element.clientTop + element.clientHeight - (Number.parseFloat(style.paddingBottom) || 0)
  return contentBottom - bottom
}

/** The table a `[table]` draws: its own, not one written inside a cell. */
const tableOf = (element: HTMLElement) =>
  [...element.querySelectorAll<HTMLTableElement>('table')].find(
    (table) => !table.parentElement?.closest('table'),
  )

/** Gives one `[table]` with a written height's body rows the height left in it (TBL-010). */
function fillTable(element: HTMLElement) {
  const table = tableOf(element)
  const rows = [...(table?.tBodies ?? [])].flatMap((body) => [...body.rows])
  // A box that is not laid out, as in a hidden pane, has nothing to measure.
  if (!rows.length || element.clientHeight === 0) return
  const room = roomUnder(element)
  if (room < 0.5) return
  const scale = scaleOf(element)
  const natural = rows.map((row) => row.getBoundingClientRect().height * scale)
  const total = natural.reduce((all, height) => all + height, 0) + room
  const heights = shareRows(total, natural)
  for (const [index, row] of rows.entries()) {
    row.style.height = `${(heights[index] ?? 0).toFixed(3)}px`
    row.setAttribute(FILLED_ROW, '')
  }
  // A row is drawn at least as tall as its height says, and the rules between rows may weigh on
  // it: what is still left, or taken over, is shared once more.
  const over = -roomUnder(element)
  if (Math.abs(over) < 0.5) return
  const fixed = shareRows(total - over, natural)
  for (const [index, row] of rows.entries())
    row.style.height = `${Math.max(0, fixed[index] ?? 0).toFixed(3)}px`
}

/** Fills every `[table]` with a written height under `root` (TBL-010). */
export function fillTables(root: Roots) {
  for (const one of rootsOf(root)) for (const element of within(one, FILLS)) fillTable(element)
}

/** Gives each row of a filled table in the output the height its drawn copy took (TBL-010). */
export function keepFilledRows(host: ParentNode, content: ParentNode) {
  const drawn = [...host.querySelectorAll<HTMLElement>(`${FILLS} tr`)]
  for (const [index, row] of [...content.querySelectorAll<HTMLElement>(`${FILLS} tr`)].entries()) {
    const height = drawn[index]?.style.height
    if (height) row.style.height = height
  }
}
