import { describe, expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../../format'
import { readText, readWritten } from '../../text'
import { chartElements, compileChartFormulas, readChart, readChartCsv } from './chart'
import { chartSpec, tickText, valueAxis } from './chart-spec'

const chartOf = (source: string) => {
  const node = chartElements(readWritten(source).tree)[0]
  if (!node) throw new Error('no chart')
  return node
}
const findings = (source: string) =>
  readWritten(source).findings.map((f) => [f.code, f.detail ?? ''] as const)
const specOf = (source: string) => {
  const { chart } = readChart(chartOf(source))
  const table = readChartCsv(chart.body).table
  return chartSpec(chart, { table })
}

const ROOMS = [
  '[chart type=bar y-title="残響時間（秒）":',
  '  部屋,500 Hz,2 kHz',
  '  講義室,1.2,0.9',
  '  音楽室,1.8,1.4',
  '  会議室,0.6,0.5',
  ']',
  '',
].join('\n')

describe('CHT-001: a chart element', () => {
  it('CHT-001: reads its kind, titles, legend and axes', () => {
    const { chart, problems } = readChart(
      chartOf(
        '[chart type=scatter x-title="t" y-title="$v$" legend=top domain=(-pi, pi) range=(-1.2, 1.2):\n  x,y\n  1,2\n]\n',
      ),
    )
    expect(problems).toEqual([])
    expect(chart.type).toBe('scatter')
    expect(chart.legend).toBe('top')
    expect(chart.xTitle).toBe('t')
    expect(chart.yTitle).toBe('$v$')
    expect(chart.domain?.[0]).toBeCloseTo(-Math.PI)
    expect(chart.range).toEqual([-1.2, 1.2])
    expect(chart.source).toBe('body')
  })

  it('CHT-001: is a line when no type is written, and another type is bad-value', () => {
    expect(readChart(chartOf('[chart:\n  a,b\n  1,2\n]\n')).chart.type).toBe('line')
    expect(findings('[chart type=area:\n  a,b\n  1,2\n]\n')).toContainEqual([
      'bad-value',
      'chart type',
    ])
    expect(findings('[chart legend=left:\n  a,b\n  1,2\n]\n')).toContainEqual([
      'bad-value',
      'chart legend',
    ])
  })

  it('CHT-001: f is read as one series per formula, labels name them, and pairs only with line', () => {
    const node = chartOf(
      '[chart f="sin(x); cos(x)" labels=("sin", "cos") domain=(-pi, pi) range=(-1.2, 1.2):]\n',
    )
    const { chart, problems } = readChart(node)
    expect(problems).toEqual([])
    expect(chart.formulas).toEqual(['sin(x)', 'cos(x)'])
    expect(chart.labels).toEqual(['sin', 'cos'])
    const formulas = compileChartFormulas(chart.formulas, {})
    if (!('fns' in formulas)) throw new Error('not compiled')
    const { spec } = chartSpec(chart, { formulas, samples: 11 })
    expect(spec.series.map((s) => s.name)).toEqual(['sin', 'cos'])
    expect(spec.series[0]?.points).toHaveLength(11)
    expect(spec.smooth).toBe(true)
    expect(spec.legend).toBe('bottom')
    expect(spec.y?.min).toBe(-1.2)
    expect(findings('[chart type=bar f="x":]\n')).toContainEqual(['bad-value', 'chart type'])
    expect(findings('[chart labels=("a"):\n  a,b\n  1,2\n]\n')).toContainEqual([
      'bad-value',
      'chart labels',
    ])
    // Without labels, the legend names the formula itself.
    const plain = readChart(chartOf('[chart f="x^2":]\n')).chart
    const compiled = compileChartFormulas(plain.formulas, {})
    if (!('fns' in compiled)) throw new Error('not compiled')
    const one = chartSpec(plain, { formulas: compiled, samples: 3 }).spec
    expect(one.series[0]?.name).toBe('x^2')
    expect(one.x?.min).toBe(0)
    expect(one.x?.max).toBe(1)
    expect(one.legend).toBe('none')
  })

  it('CHT-001: a formula the deck cannot read is bad-value', () => {
    const said = readText('[chart f="nope(x)":]\n').findings.filter((f) => f.code === 'bad-value')
    expect(said.map((f) => f.detail)).toEqual(['chart f: nope(x): unknown name nope'])
  })

  it('CHT-001: bars take items and include 0; a line of numbers has a number axis', () => {
    const { spec, problems } = specOf(ROOMS)
    expect(problems).toEqual([])
    expect(spec.categories).toEqual(['講義室', '音楽室', '会議室'])
    expect(spec.series.map((s) => s.name)).toEqual(['500 Hz', '2 kHz'])
    expect(spec.y).toEqual({ min: 0, max: 2, step: 0.5, ticks: [0, 0.5, 1, 1.5, 2] })
    expect(spec.legend).toBe('bottom')
    const line = specOf('[chart:\n  t,v\n  0,10\n  5,30\n  10,25\n]\n').spec
    expect(line.categories).toBeUndefined()
    expect(line.x).toEqual({ min: 0, max: 10, step: 2, ticks: [0, 2, 4, 6, 8, 10] })
    expect(line.y?.min).toBe(10)
    expect(line.legend).toBe('none')
  })

  it('CHT-001: a pie uses the first value column and says the others are not used', () => {
    const { spec, problems } = specOf('[chart type=pie:\n  a,b,c\n  x,1,2\n  y,3,4\n]\n')
    expect(spec.series).toHaveLength(1)
    expect(spec.legend).toBe('bottom')
    expect(spec.x).toBeUndefined()
    expect(problems.map((p) => p.code)).toEqual(['bad-value'])
  })

  it('CHT-001: axes widen to steps of 1, 2 and 5 with about five ticks', () => {
    expect(valueAxis(0.13, 0.87)).toMatchObject({ min: 0, max: 1, step: 0.2 })
    expect(valueAxis(3, 97, { zero: true })).toMatchObject({ min: 0, max: 100, step: 20 })
    expect(valueAxis(-3.2, 4.1)).toMatchObject({ min: -4, max: 6, step: 2 })
    expect(valueAxis(5, 5).ticks.length).toBeGreaterThan(1)
    expect(valueAxis(0, 0, { written: [-1.2, 1.2] })).toMatchObject({ min: -1.2, max: 1.2 })
    expect(tickText(0.5, 0.5)).toBe('0.5')
    expect(tickText(20, 20)).toBe('20')
    expect(tickText(-0, 0.1)).toBe('0.0')
  })
})

describe('CHT-002: the CSV written in its body', () => {
  it('CHT-002: is raw text: quotes, commas, ;, $, [ stay data', () => {
    const source = [
      '[chart type=bar:',
      '  city,"v, 1"',
      '  "Tokyo, JP",1',
      '  ;comment,2',
      '  $5,3',
      '  [速報],4',
      '  "two',
      '  lines",5',
      ']',
      '',
    ].join('\n')
    const { spec, problems } = specOf(source)
    expect(problems).toEqual([])
    expect(spec.categories).toEqual(['Tokyo, JP', ';comment', '$5', '[速報]', 'two\nlines'])
    expect(spec.series[0]?.name).toBe('v, 1')
    expect(readWritten(source).findings.filter((f) => f.level !== 'note')).toEqual([])
  })

  it('CHT-002: takes the structural indent off, keeping extra indent as data', () => {
    const { chart } = readChart(chartOf('[box:\n  [chart:\n    a,b\n     x,1\n  ]\n]\n'))
    expect(chart.body.split('\n')).toEqual(['a,b', ' x,1'])
  })

  it('CHT-002: reads LF, CRLF and CR alike', () => {
    for (const eol of ['\n', '\r\n', '\r']) {
      const source = ['[chart type=bar:', '  a,b', '  x,1', '  y,2', ']', ''].join(eol)
      expect(specOf(source).spec.categories, JSON.stringify(eol)).toEqual(['x', 'y'])
    }
  })

  it('CHT-002: a page break at column 0 ends the chart and starts the next page', () => {
    const read = readWritten('[chart:\n  a,b\n  1,2\n+++\nNext page\n')
    expect(read.findings.map((f) => f.code)).toContain('unclosed-element')
    const pages = read.tree.children.filter((c) => typeof c !== 'string')
    expect(pages).toHaveLength(2)
    expect(JSON.stringify(pages[1])).toContain('Next page')
    expect(JSON.stringify(pages[0])).not.toContain('Next page')
  })

  it('CHT-002: a cell that is not a number is a missing point and said once with its place', () => {
    const source = '[chart type=bar:\n  a,b,c\n  x,"1,234",12%\n  y,,3 s\n]\n'
    const { spec } = specOf(source)
    expect(spec.series[0]?.points.map(([, y]) => y)).toEqual([null, null])
    const said = readWritten(source).findings.filter((f) => f.code === 'chart-not-number')
    expect(said).toHaveLength(1)
    expect(said[0]?.detail).toBe('row 2, column 2: 1,234')
    expect(said[0]?.line).toBe(3)
    expect(specOf('[chart:\n  a,b\n  1, -0.5 \n  2,1e3\n]\n').spec.series[0]?.points).toEqual([
      [1, -0.5],
      [2, 1000],
    ])
  })

  it('CHT-002: rows of other lengths are csv-uneven', () => {
    expect(findings('[chart:\n  a,b\n  1,2,3\n]\n').map(([c]) => c)).toContain('csv-uneven')
  })

  it('CHT-002: data written two ways draws the frame alone and says which', () => {
    const source = '[chart src="data.csv" f="x":\n  a,b\n  1,2\n]\n'
    expect(findings(source)).toContainEqual(['chart-data-conflict', 'body, src, f'])
    expect(specOf(source).spec.empty).toBe(true)
  })

  it('CHT-002: no data, or a header row alone, is chart-no-data', () => {
    expect(findings('[chart:]\n').map(([c]) => c)).toContain('chart-no-data')
    expect(findings('[chart:\n  a,b\n]\n').map(([c]) => c)).toContain('chart-no-data')
  })

  it('CHT-002: formatting keeps the CSV and evens the structural indent', () => {
    const source = '[box:\n[chart:\n  a, b\n  "x ,y",1\n]\n]\n'
    const formatted = applyChanges(source, formatKoma(source).changes)
    expect(formatted).toContain('a, b')
    expect(formatted).toContain('"x ,y",1')
    expect(applyChanges(formatted, formatKoma(formatted).changes)).toBe(formatted)
    const done = applyChanges(ROOMS, formatKoma(ROOMS).changes)
    expect(done).toBe(ROOMS)
  })
})
