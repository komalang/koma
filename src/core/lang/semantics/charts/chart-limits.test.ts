import { describe, expect, it } from 'vitest'
import { readWritten } from '../../text'
import { chartElements, readChart, readChartCsv } from './chart'
import { chartSpec, tickText, valueAxis } from './chart-spec'

describe('CHT-001: axes at the ends of what numbers can say', () => {
  it('CHT-001: an axis whose step is below the numbers’ precision ends, with few ticks', () => {
    const axis = valueAxis(0, 0, { written: [1e16, 1e16 + 4] })
    expect(axis.ticks.length).toBeGreaterThanOrEqual(2)
    expect(axis.ticks.length).toBeLessThanOrEqual(51)
  })

  it('CHT-001: an axis spanning more than a number can hold ends with finite ends', () => {
    for (const axis of [valueAxis(-1e308, 1e308), valueAxis(0, 0, { written: [-1e308, 1e308] })]) {
      expect(Number.isFinite(axis.min)).toBe(true)
      expect(Number.isFinite(axis.max)).toBe(true)
      expect(axis.ticks.length).toBeLessThanOrEqual(51)
      expect(axis.ticks.every(Number.isFinite)).toBe(true)
    }
  })

  it('CHT-001: tiny values keep their digits on the axis and in the tick text', () => {
    const axis = valueAxis(1e-25, 3e-25)
    expect(axis.max).toBeGreaterThan(axis.min)
    expect(new Set(axis.ticks).size).toBe(axis.ticks.length)
    const texts = axis.ticks.map((t) => tickText(t, axis.step))
    expect(new Set(texts).size).toBe(texts.length)
  })

  it('CHT-002: a value too large for a number is not a number', () => {
    const node = chartElements(readWritten('[chart:\n  a,b\n  1,1e400\n]\n').tree)[0]
    if (!node) throw new Error('no chart')
    const { chart } = readChart(node)
    const { spec, problems } = chartSpec(chart, { table: readChartCsv(chart.body).table })
    expect(problems.map((p) => p.code)).toContain('chart-not-number')
    expect(spec.series[0]?.points[0]?.[1]).toBeNull()
  })
})

it('CHT-001: a pie’s negative values are not drawn and are said', () => {
  const node = chartElements(readWritten('[chart type=pie:\n  k,v\n  a,2\n  b,-1\n]\n').tree)[0]
  if (!node) throw new Error('no chart')
  const { chart } = readChart(node)
  const { problems } = chartSpec(chart, { table: readChartCsv(chart.body).table })
  expect(problems).toContainEqual({
    code: 'bad-value',
    detail: 'chart pie: negative values are not drawn',
  })
})

describe('CHT-002: where a chart’s findings are said', () => {
  const said = (source: string, code: string) =>
    readWritten(source).findings.filter((f) => f.code === code)

  it('CHT-002: a cell that is not a number is said on the line it is written on', () => {
    // Line 5 holds the bad cell: a blank line and a cell over two lines come before it.
    const source = '[chart type=bar:\n  k,v\n\n  "a\n  b",1\n  c,x\n]\n'
    expect(said(source, 'chart-not-number').map((f) => f.line)).toEqual([6])
    const head = '[chart type=bar: k,v\n  a,1\n  b,x\n]\n'
    expect(said(head, 'chart-not-number').map((f) => f.line)).toEqual([3])
  })

  it('CHT-002: CSV that cannot be read is said once', () => {
    const source = '[chart:\n  k,v\n  "a,1\n]\n'
    expect(said(source, 'bad-value')).toHaveLength(1)
    expect(said(source, 'chart-no-data')).toHaveLength(0)
  })

  it('CHT-004: a scatter keeps its x column’s name for the workbook', () => {
    const node = chartElements(readWritten('[chart type=scatter:\n  time,v\n  1,2\n]\n').tree)[0]
    if (!node) throw new Error('no chart')
    const { chart } = readChart(node)
    expect(chartSpec(chart, { table: readChartCsv(chart.body).table }).spec.xName).toBe('time')
  })
})
