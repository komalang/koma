import { expect, it } from 'vitest'
import type { Node } from '../../core/lang/tree'
import { chartInputOf, keepChartInput } from './chart-inputs'
import type { ChartInput } from './chart-types'

const read = {
  type: 'bar',
  legend: 'auto',
  formulas: [],
  body: '',
  source: 'src',
  written: ['src'],
}
const input = (rows = 1, columns = 2): ChartInput => ({
  read: read as never,
  table: {
    headers: Array.from({ length: columns }, (_, i) => `h${i}`),
    rows: Array.from({ length: rows }, () => Array.from({ length: columns }, () => '1')),
  },
})
const node = () => ({}) as Node

it('CHT-003: a chart read again keeps its key and is not copied, however large its table', () => {
  const chart = node()
  // A large file's table, as the deck reads it once: kept by reference, never written out.
  const large = input(250_000, 4)
  const key = keepChartInput(chart, large)
  for (let i = 0; i < 100; i++) expect(keepChartInput(chart, large)).toBe(key)
  expect(chartInputOf(key)).toBe(large)
})

it('CHT-003: the oldest charts are let go past the bounds, and one drawn again is kept newest', () => {
  const first = keepChartInput(node(), input())
  const shown = keepChartInput(node(), input())
  for (let i = 0; i < 1500; i++) {
    keepChartInput(node(), input())
    // The chart on screen is drawn again, as on a resize, and so stays.
    if (i % 100 === 0) expect(chartInputOf(shown)).toBeDefined()
  }
  expect(chartInputOf(first)).toBeUndefined()
  expect(chartInputOf(shown)).toBeDefined()
  // Many cells let older charts go sooner than their number would.
  const small = keepChartInput(node(), input())
  keepChartInput(node(), input(600_000, 4))
  expect(chartInputOf(small)).toBeUndefined()
})
