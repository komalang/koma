// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest'
import { chartElements, readChart, readChartCsv } from '../../core/lang/semantics/charts/chart'
import { chartSpec, valueAxis } from '../../core/lang/semantics/charts/chart-spec'
import { readWritten } from '../../core/lang/text'
import { buildDeck } from '../../core/model/deck'
import { renderSlide } from '../slide'
import { drawCharts, loadCharts } from './chart'
import { chartSvg } from './chart-draw'
import { keepChartInput } from './chart-inputs'

beforeAll(() => loadCharts())

const html = (text: string, options = {}) => {
  const slide = buildDeck(text).slides[0]
  if (!slide) throw new Error('no page')
  return renderSlide(slide, options)
}

const ROOMS = [
  '[chart type=bar y-title="Time (s)" x=100px y=100px w=1000px h=600px:',
  '  Room,500 Hz,2 kHz',
  '  Hall,1.2,0.9',
  '  Studio,1.8,1.4',
  ']',
  '',
].join('\n')

const parse = (svg: string) => new DOMParser().parseFromString(svg, 'image/svg+xml')

describe('CHT-003: a chart drawn as SVG', () => {
  it('CHT-003: draws a placed chart at its size with its axes, ticks, legend and bars', () => {
    const drawn = html(ROOMS)
    expect(drawn).toContain('data-tag="chart"')
    expect(drawn).toContain('width:1000px')
    const svg = /<svg class="koma-chart-svg"[\s\S]*?<\/svg>/.exec(drawn)?.[0] ?? ''
    expect(svg).toContain('width="1000"')
    expect(svg).toContain('height="600"')
    const doc = parse(svg)
    expect(doc.querySelectorAll('.chart-bar')).toHaveLength(4)
    expect([...doc.querySelectorAll('text')].map((t) => t.textContent)).toEqual(
      expect.arrayContaining([
        '0.0',
        '0.5',
        '2.0',
        'Hall',
        'Studio',
        'Time (s)',
        '500 Hz',
        '2 kHz',
      ]),
    )
    // Series colours come from the theme by their number, not written colours (UI-004).
    expect(svg).not.toMatch(/fill="#|stroke="#/)
    expect(
      [...doc.querySelectorAll('.chart-bar')].map((b) => b.getAttribute('data-series')),
    ).toEqual(['1', '1', '2', '2'])
  })

  it('CHT-003: places the ticks along the axis from its bottom to its top', () => {
    const read = readChart(buildDeck(ROOMS).slides[0]?.content.boxes[0]?.node as never).chart
    const { spec } = chartSpec(read, { table: readChartCsv(read.body).table })
    const doc = parse(chartSvg(spec, 800, 400, 20))
    const ys = [...doc.querySelectorAll('text[text-anchor="end"]')].map((t) =>
      Number(t.getAttribute('y')),
    )
    expect(ys.length).toBe(spec.y?.ticks.length)
    expect([...ys].sort((a, b) => b - a)).toEqual(ys)
    // The legend is below the plot.
    const legendY = Number(doc.querySelector('.chart-legend text')?.getAttribute('y'))
    expect(legendY).toBeGreaterThan(Math.max(...ys))
  })

  it('CHT-003: a legend at the top or right is drawn there', () => {
    const spec = {
      type: 'line' as const,
      legend: 'right' as const,
      x: valueAxis(0, 10),
      y: valueAxis(0, 1),
      series: [
        {
          name: 'a',
          points: [
            [0, 0],
            [10, 1],
          ] as [number, number][],
        },
        {
          name: 'b',
          points: [
            [0, 1],
            [10, null],
          ] as [number, number | null][],
        },
      ],
      written: {},
    }
    const right = parse(chartSvg(spec, 800, 400, 20))
    expect(Number(right.querySelector('.chart-legend text')?.getAttribute('x'))).toBeGreaterThan(
      600,
    )
    const top = parse(chartSvg({ ...spec, legend: 'top' }, 800, 400, 20))
    expect(Number(top.querySelector('.chart-legend text')?.getAttribute('y'))).toBeLessThan(40)
    expect(right.querySelectorAll('.chart-line')).toHaveLength(2)
  })

  it('CHT-003: a pie draws a slice per item in turn, and its items in the legend', () => {
    const drawn = html(
      '[chart type=pie x=0px y=0px w=600px h=400px:\n  k,v\n  a,1\n  b,1\n  c,2\n]\n',
    )
    const doc = parse(/<svg class="koma-chart-svg"[\s\S]*?<\/svg>/.exec(drawn)?.[0] ?? '')
    expect(
      [...doc.querySelectorAll('.chart-slice')].map((s) => s.getAttribute('data-series')),
    ).toEqual(['1', '2', '3'])
    expect([...doc.querySelectorAll('.chart-legend text')].map((t) => t.textContent)).toEqual([
      'a',
      'b',
      'c',
    ])
  })

  it('CHT-003: a chart with no h is three fifths as tall as wide, in a page and in a flow', () => {
    expect(html('[chart x=0px y=0px w=500px:\n  a,b\n  1,2\n]\n')).toContain('height:300px')
    expect(html('[col:\n  [chart:\n    a,b\n    1,2\n  ]\n]\n')).toContain('aspect-ratio:5/3')
  })

  it('CHT-003: a function chart breaks its line where it has no value, and is drawn again', () => {
    const drawn = html('[chart f="1/(x-0.5)" range=(-10, 10) x=0px y=0px w=400px h=240px:]\n')
    const d = /class="chart-line" data-series="1" d="([^"]*)"/.exec(drawn)?.[1] ?? ''
    expect((d.match(/M/g) ?? []).length).toBeGreaterThanOrEqual(2)
    expect(drawn).toContain('&quot;programs&quot;')
  })

  it('CHT-003: drawCharts draws a chart again for the size it is laid out at', () => {
    const holder = document.createElement('div')
    holder.innerHTML = html('[chart f="x" x=0px y=0px w=400px h=240px:]\n')
    const chart = holder.querySelector<HTMLElement>('.koma-chart')
    if (!chart) throw new Error('no chart')
    Object.defineProperty(chart, 'clientWidth', { value: 300 })
    Object.defineProperty(chart, 'clientHeight', { value: 200 })
    drawCharts(holder)
    expect(chart.querySelector('svg')?.getAttribute('width')).toBe('300')
  })

  it('CHT-001: a figure draws its chart where the picture goes, the rest its caption', () => {
    const drawn = html(
      '[figure x=0px y=0px w=800px h=600px:\n  [chart:\n    a,b\n    1,2\n  ]\n  Caption here\n]\n',
    )
    expect(drawn).toMatch(/koma-figure-media" data-chart-media="">.*koma-chart/s)
    expect(drawn).toMatch(/<figcaption>.*Caption here.*<\/figcaption>/s)
    expect(drawn).not.toMatch(/<figcaption>.*koma-chart.*<\/figcaption>/s)
  })

  it('CHT-002: data written two ways draws the frame alone', () => {
    const drawn = html('[chart f="x" x=0px y=0px w=400px h=240px:\n  a,b\n  1,2\n]\n')
    expect(drawn).toContain('class="chart-axis" data-frame="box"')
    expect(drawn).not.toContain('class="chart-line"')
  })

  it('CHT-001: a src chart reads its file as a table does', () => {
    const tables = new Map([
      [
        'data.csv',
        {
          headers: ['k', 'v'],
          rows: [
            ['a', '1'],
            ['b', '3'],
          ],
          warnings: [],
        },
      ],
    ])
    const drawn = html('[chart type=bar src="data.csv" x=0px y=0px w=400px h=240px:]\n', { tables })
    expect((drawn.match(/chart-bar/g) ?? []).length).toBe(2)
  })
})

describe('CHT-003: publication-style axes', () => {
  const read = (source: string) => {
    const chart = readChart(buildDeck(source).slides[0]?.content.boxes[0]?.node as never).chart
    return chartSpec(chart, { table: readChartCsv(chart.body).table }).spec
  }
  const numeric = read(
    '[chart range=(-1, 1) x=0px y=0px w=800px h=400px:\n  t,v\n  -4,-1\n  4,1\n]\n',
  )
  /** The ticks' ends, as [x1, y1, x2, y2]. */
  const ticks = (doc: Document) =>
    [...doc.querySelectorAll('.chart-tick')].map((t) => {
      const [, x, y, turn, to] = /^M([\d.]+),([\d.]+)([HV])([\d.]+)$/.exec(
        t.getAttribute('d') ?? '',
      ) ?? ['', '0', '0', 'H', '0']
      return turn === 'H'
        ? [Number(x), Number(y), Number(to), Number(y)]
        : [Number(x), Number(y), Number(x), Number(to)]
    })
  const corners = (doc: Document) => {
    const d = doc.querySelector('[data-frame]')?.getAttribute('d') ?? ''
    const [l = 0, t = 0, r = 0, b = 0] = (d.match(/-?[\d.]+/g) ?? []).map(Number)
    return { l, t, r, b }
  }

  it('CHT-003: a numeric x–y chart is boxed, its ticks inward on all four sides', () => {
    const doc = parse(chartSvg(numeric, 800, 400, 20))
    const frame = doc.querySelector('.chart-axis[data-frame]')
    expect(frame?.getAttribute('data-frame')).toBe('box')
    expect(frame?.getAttribute('d')).toMatch(/^M[\d.]+,[\d.]+H[\d.]+V[\d.]+H[\d.]+Z$/)
    const { l, t, r, b } = corners(doc)
    const tick = 20 * 0.32
    const all = ticks(doc)
    const side = (test: (p: number[]) => boolean) => all.filter(test)
    // [x1, x2] or [y1, y2] from the spine inward, by the tick's length.
    const left = side(([x1, , x2]) => x1 === l && x2 === Math.round((l + tick) * 10) / 10)
    const right = side(([x1, , x2]) => x1 === r && x2 === Math.round((r - tick) * 10) / 10)
    const bottom = side(([, y1, , y2]) => y1 === b && y2 === Math.round((b - tick) * 10) / 10)
    const top = side(([, y1, , y2]) => y1 === t && y2 === Math.round((t + tick) * 10) / 10)
    for (const one of [left, right, bottom, top]) expect(one.length).toBeGreaterThan(0)
    expect(left.length).toBe(right.length)
    expect(bottom.length).toBe(top.length)
    expect(left.length + right.length + bottom.length + top.length).toBe(all.length)
    // No tick lies on the spine that crosses its own.
    for (const [, y] of left) expect(y === t || y === b).toBe(false)
    for (const [x] of bottom) expect(x === l || x === r).toBe(false)
  })

  it('CHT-003: a bar chart keeps an L of two spines with inward ticks on its values only', () => {
    const doc = parse(chartSvg(read(ROOMS), 800, 400, 20))
    const frame = doc.querySelector('.chart-axis[data-frame]')
    expect(frame?.getAttribute('data-frame')).toBe('l')
    expect(frame?.getAttribute('d')).toMatch(/^M[\d.]+,[\d.]+V[\d.]+H[\d.]+$/)
    const d = frame?.getAttribute('d') ?? ''
    const [l] = (d.match(/[\d.]+/g) ?? []).map(Number) as number[]
    const all = ticks(doc)
    expect(all.length).toBeGreaterThan(0)
    for (const [x1, y1, x2, y2] of all) {
      expect(x1).toBe(l)
      expect(x2).toBeCloseTo((l as number) + 20 * 0.32, 0)
      expect(y2).toBe(y1)
    }
  })

  it('CHT-003: negative tick labels are set with a true minus sign', () => {
    const labels = [...parse(chartSvg(numeric, 800, 400, 20)).querySelectorAll('text')].map(
      (t) => t.textContent ?? '',
    )
    expect(labels.some((t) => t.startsWith('\u2212'))).toBe(true)
    expect(labels.some((t) => t.includes('-'))).toBe(false)
  })

  it('CHT-003: the axes are drawn over the marks; lines bleed past the frame, bars do not', () => {
    const svg = chartSvg(numeric, 800, 400, 20)
    expect(svg.indexOf('class="chart-marks"')).toBeLessThan(svg.indexOf('data-frame'))
    const doc = parse(svg)
    const clip = doc.querySelector('clipPath rect')
    const { l, t } = corners(doc)
    expect(Number(clip?.getAttribute('x'))).toBeLessThan(l as number)
    expect(Number(clip?.getAttribute('y'))).toBeLessThan(t as number)
    const bars = parse(chartSvg(read(ROOMS), 800, 400, 20))
    const barClip = bars.querySelector('clipPath rect')
    const [bl, bt] = (
      bars
        .querySelector('[data-frame]')
        ?.getAttribute('d')
        ?.match(/[\d.]+/g) ?? []
    ).map(Number)
    expect(Number(barClip?.getAttribute('x'))).toBe(bl)
    expect(Number(barClip?.getAttribute('y'))).toBe(bt)
  })
})

describe('CHT-003: a chart at the ends of what numbers can say', () => {
  it('CHT-003: never writes a length that is not finite', () => {
    for (const range of ['(-1e308, 1e308)', '(1e16, 10000000000000004)']) {
      const drawn = html(
        `[chart range=${range} x=0px y=0px w=400px h=240px:\n  a,b\n  1,2\n  2,3\n]\n`,
      )
      expect(drawn, range).not.toMatch(/Infinity|NaN/)
    }
  })
})

describe('CHT-001: math in an axis title', () => {
  it('CHT-001: draws $…$ in an axis title as math, the rest as text', () => {
    const drawn = html(
      '[chart x-title="time $t$ (s)" y-title="$\\\\alpha$" x=0px y=0px w=600px h=360px:\n  t,v\n  0,1\n  1,2\n]\n',
    )
    const svg = /<svg class="koma-chart-svg"[\s\S]*?<\/svg>/.exec(drawn)?.[0] ?? ''
    expect(svg.match(/<foreignObject/g)).toHaveLength(2)
    expect(svg).toMatch(/class="math"/)
    expect(svg).toContain('time ')
    expect(svg).not.toContain('$t$')
  })
})

describe('CHT-003: labels and drawings that share a page', () => {
  it('CHT-003: items too many for their labels show every few, not on each other', () => {
    const rows = Array.from({ length: 40 }, (_, i) => `  a long item name ${i},${i}`).join('\n')
    const drawn = html(`[chart type=bar x=0px y=0px w=600px h=360px:\n  k,v\n${rows}\n]\n`)
    const labels = (drawn.match(/>a long item name/g) ?? []).length
    expect(labels).toBeGreaterThan(1)
    expect(labels).toBeLessThan(40)
  })

  it('CHT-003: two charts of one size on a page cut their marks each with its own path', () => {
    const one = 'x=0px y=0px w=600px h=360px:\n  k,v\n  a,1\n]\n'
    const drawn = html(`[chart ${one}[chart ${one}`)
    const ids = [...drawn.matchAll(/<clipPath id="([^"]+)"/g)].map((m) => m[1])
    expect(ids).toHaveLength(2)
    expect(new Set(ids).size).toBe(2)
  })
})

it('CHT-001: drawn again, an axis title keeps its math as drawn since, not as first written', () => {
  const holder = document.createElement('div')
  holder.innerHTML = html(
    '[chart x-title="time $t$" x=0px y=0px w=400px h=240px:\n  t,v\n  0,1\n]\n',
  )
  const title = holder.querySelector('foreignObject[data-axis="x"] > .chart-title-html')
  if (!title) throw new Error('no title')
  title.innerHTML = 'drawn math'
  const chart = holder.querySelector<HTMLElement>('.koma-chart')
  if (!chart) throw new Error('no chart')
  Object.defineProperty(chart, 'clientWidth', { value: 300 })
  Object.defineProperty(chart, 'clientHeight', { value: 200 })
  drawCharts(holder)
  expect(chart.querySelector('svg')?.getAttribute('width')).toBe('300')
  expect(chart.querySelector('.chart-title-html')?.innerHTML).toBe('drawn math')
})

it('CHT-003: a chart written before its drawing loads is drawn once it is, from what the page read', () => {
  const key = keepChartInput({} as never, {
    read: readChart(
      chartElements(readWritten('[chart type=bar:\n  k,v\n  a,1\n]\n').tree)[0] as never,
    ).chart,
    table: { headers: ['k', 'v'], rows: [['a', '1']] },
  })
  const holder = document.createElement('div')
  holder.innerHTML = `<div class="koma-chart" data-chart-key="${key}"></div>`
  drawCharts(holder)
  expect(holder.querySelectorAll('.chart-bar')).toHaveLength(1)
})

describe('CHT-003: an element that only looks like a chart', () => {
  const evil = '<img src="x" onerror="window.__chartRan = 1">'
  const read = {
    type: 'bar',
    legend: 'auto',
    formulas: [],
    body: '',
    source: 'body',
    written: ['body'],
    xTitle: '$x$',
  }
  const input = JSON.stringify({
    read,
    table: { headers: ['k', 'v'], rows: [['a', '1']] },
    titles: { x: evil },
  })
  const spec = JSON.stringify({
    spec: { type: 'bar', legend: 'none', series: [], written: {} },
    titles: { x: evil },
  })

  it('CHT-003: as raw HTML writes it, with what it says of itself, draws nothing and runs nothing', () => {
    const holder = document.createElement('div')
    holder.innerHTML = [
      `<div class="koma-chart" data-chart-input='${input}'></div>`,
      `<div class="koma-chart" data-chart-key="guess-1" data-chart-input='${input}'></div>`,
      `<div class="koma-chart" data-chart-key="guess-2" data-chart='${spec}'><svg class="koma-chart-svg" data-w="1" data-h="1" data-size="1"></svg></div>`,
    ].join('')
    document.body.append(holder)
    for (const one of holder.querySelectorAll<HTMLElement>('.koma-chart')) {
      Object.defineProperty(one, 'clientWidth', { value: 300 })
      Object.defineProperty(one, 'clientHeight', { value: 200 })
    }
    drawCharts(holder)
    expect(holder.querySelector('img')).toBeNull()
    expect(holder.querySelector('foreignObject')).toBeNull()
    expect(holder.querySelectorAll('.chart-bar')).toHaveLength(0)
    expect((window as { __chartRan?: number }).__chartRan).toBeUndefined()
    holder.remove()
  })

  it('CHT-001: a title’s HTML is made safe before it is drawn', () => {
    const key = keepChartInput({} as never, {
      read: read as never,
      table: { headers: ['k', 'v'], rows: [['a', '1']] },
      titles: { x: `kept ${evil}<script>window.__chartRan = 2</script>` },
    })
    const holder = document.createElement('div')
    holder.innerHTML = `<div class="koma-chart" data-chart-key="${key}"></div>`
    drawCharts(holder)
    const title = holder.querySelector('.chart-title-html')
    expect(title?.textContent).toContain('kept')
    expect(title?.querySelector('script')).toBeNull()
    expect(title?.querySelector('img')?.getAttribute('onerror') ?? null).toBeNull()
  })
})
