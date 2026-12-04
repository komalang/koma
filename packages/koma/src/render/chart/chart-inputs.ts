/**
 * What the page read for each chart it wrote (CHT-003), kept here by a key only the page knows.
 * A chart is drawn only from what is kept, never from what an element in the page says of itself,
 * so an element written to look like a chart, as in a deck's raw HTML, is no chart and draws
 * nothing.
 *
 * A chart is known by the element it was read from: read again, it keeps its key and becomes
 * the newest. The oldest are let go once more charts, or more cells of their data, are kept than
 * the bounds allow; a table read from a file is the file's own, not a copy.
 */
import type { Node } from '../../core/lang/tree'
import type { ChartInput } from './chart-types'

/** Unguessable to anything outside this window: a deck cannot name a key it never saw. */
const SALT = (() => {
  const bytes = new Uint8Array(12)
  crypto.getRandomValues(bytes)
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
})()

/** The most charts kept, and the most cells of their tables. */
const KEEP = 1000
const KEEP_CELLS = 2_000_000

interface Kept {
  input: ChartInput
  cells: number
}

/** Oldest first: a chart read or drawn again moves to the end. */
const byKey = new Map<string, Kept>()
const keys = new WeakMap<Node, string>()
let cells = 0
let count = 0

const cellsOf = (input: ChartInput) =>
  1 + (input.table ? (input.table.rows.length + 1) * input.table.headers.length : 0)

/** `key` kept as the newest, with `kept`. */
function keep(key: string, kept: Kept) {
  const before = byKey.get(key)
  if (before) {
    cells -= before.cells
    byKey.delete(key)
  }
  byKey.set(key, kept)
  cells += kept.cells
  for (const [oldest, value] of byKey) {
    if (byKey.size <= KEEP && cells <= KEEP_CELLS) break
    if (oldest === key) break
    byKey.delete(oldest)
    cells -= value.cells
  }
}

/** The key the chart read from `node` as `input` is written with, the same each time it is read. */
export function keepChartInput(node: Node, input: ChartInput): string {
  const key = keys.get(node) ?? `${SALT}-${++count}`
  keys.set(node, key)
  keep(key, { input, cells: cellsOf(input) })
  return key
}

/** What the page read for the chart written with `key`, when it wrote one; it is now the newest. */
export function chartInputOf(key: string | undefined): ChartInput | undefined {
  const kept = key === undefined ? undefined : byKey.get(key)
  if (!kept || key === undefined) return undefined
  keep(key, kept)
  return kept.input
}
