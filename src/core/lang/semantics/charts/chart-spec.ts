/**
 * What a chart draws (CHT-001, CHT-003): its series and the axes they need, rounded out to steps of
 * 1, 2 or 5 with about five ticks each. Only what draws a chart reads this, so it is loaded with
 * the drawing, not with the reading of a deck (`chart.ts`).
 */
import {
  type ChartFormulas,
  type ChartProblem,
  type ChartRead,
  type ChartSeries,
  type ChartTable,
  type ChartType,
  chartSeries,
} from './chart'

/** An axis of values: its ends and its ticks. */
export interface ValueAxis {
  min: number
  max: number
  step: number
  ticks: number[]
}

/** What a chart draws (CHT-003, CHT-004), the same for the page and for PowerPoint. */
export interface ChartSpec {
  type: ChartType
  /** Where the legend is drawn, or none. */
  legend: 'none' | 'top' | 'right' | 'bottom'
  xTitle?: string
  yTitle?: string
  /** The name of the x column, for a chart with a number axis read from a table. */
  xName?: string
  /** The item names along a category axis (bar, line of items, pie). */
  categories?: string[]
  /** The value axes; a pie has none. */
  x?: ValueAxis
  y?: ValueAxis
  series: ChartSeries[]
  /** Its series are formulas, drawn as smooth lines without marks. */
  smooth?: true
  /** The written ends, which PowerPoint keeps as its axes' own (CHT-004). */
  written: { domain?: [number, number]; range?: [number, number] }
  /** Nothing to draw but its frame (CHT-002). */
  empty?: true
}

/** A step of 1, 2 or 5 times a power of ten that cuts `span` into about `count` parts. */
function niceStep(span: number, count = 5): number {
  const raw = Math.abs(span) / count
  if (!Number.isFinite(raw) || raw <= 0) return 1
  const power = 10 ** Math.floor(Math.log10(raw))
  for (const m of [1, 2, 5, 10]) if (m * power >= raw * (1 - 1e-9)) return m * power
  return 10 * power
}

/** A number without the noise adding steps leaves in its last digits, its digits kept. */
const tidy = (n: number) => {
  const rounded = Number(n.toPrecision(12))
  return Object.is(rounded, -0) ? 0 : rounded
}

/** The most ticks an axis is drawn with, however its ends and step come out. */
const MAX_TICKS = 50

/** Ticks from `first` by `step` up to `max`, counted, never more than the cap. */
function ticksFrom(first: number, step: number, max: number): number[] | undefined {
  const count = Math.floor((max - first) / step + 1e-9)
  if (!Number.isFinite(count) || count < 0 || count > MAX_TICKS) return undefined
  const ticks = Array.from({ length: count + 1 }, (_, i) => tidy(first + i * step))
  // A step below the numbers' precision gives the same tick twice.
  return new Set(ticks).size === ticks.length ? ticks : undefined
}

/** An axis with its two ends as its only ticks, for ends no step of 1, 2 or 5 can divide. */
const endsOnly = (min: number, max: number): ValueAxis => {
  const span = max / 2 - min / 2
  return { min, max, step: span > 0 ? span : 1, ticks: min === max ? [min] : [min, max] }
}

/**
 * A value axis through `low` and `high` (CHT-001): written ends kept as they are; otherwise
 * widened to whole steps of 1, 2 or 5, with 0 in it when `zero` asks. At most 50 ticks: ends too
 * far apart for a number to hold, or too close for its precision, are drawn as the two ends.
 */
export function valueAxis(
  low: number,
  high: number,
  options: { written?: [number, number] | undefined; zero?: boolean } = {},
): ValueAxis {
  if (options.written) {
    const [a, b] = options.written
    const min = Math.min(a, b)
    const max = Math.max(a, b)
    const step = niceStep(max - min)
    const ticks = Number.isFinite(max - min)
      ? ticksFrom(Math.ceil(min / step - 1e-9) * step, step, max + step * 1e-9)
      : undefined
    return ticks ? { min, max, step, ticks } : endsOnly(min, max)
  }
  let lo = Number.isFinite(low) ? low : 0
  let hi = Number.isFinite(high) ? high : 1
  if (options.zero) {
    lo = Math.min(0, lo)
    hi = Math.max(0, hi)
  }
  if (lo === hi) {
    const by = lo === 0 ? 1 : Math.abs(lo) / 2
    lo -= by
    hi += by
  }
  if (!Number.isFinite(hi - lo)) return endsOnly(lo, hi)
  const step = niceStep(hi - lo)
  const min = tidy(Math.floor(lo / step + 1e-9) * step)
  const max = tidy(Math.ceil(hi / step - 1e-9) * step)
  const ticks = Number.isFinite(max - min) ? ticksFrom(min, step, max + step * 1e-9) : undefined
  return ticks ? { min, max, step, ticks } : endsOnly(lo, hi)
}

/**
 * A tick's number written with as many decimals as its axis's step has (CHT-001); very large and
 * very small numbers in powers of ten, with as many digits as the step tells apart.
 */
export function tickText(value: number, step: number): string {
  const scale = Math.floor(Math.log10(step) + 1e-9)
  if (Math.abs(value) >= 1e15 || scale < -6) {
    if (value === 0) return '0'
    const digits = Math.max(0, Math.min(20, Math.floor(Math.log10(Math.abs(value))) - scale))
    return value.toExponential(digits)
  }
  const written = value.toFixed(Math.min(20, Math.max(0, -scale)))
  return /^-0(?:\.0+)?$/.test(written) ? written.slice(1) : written
}

const extent = (series: readonly ChartSeries[], at: 0 | 1) => {
  let low = Number.POSITIVE_INFINITY
  let high = Number.NEGATIVE_INFINITY
  for (const one of series)
    for (const point of one.points) {
      const v = point[at]
      if (v === null || !Number.isFinite(v)) continue
      low = Math.min(low, v)
      high = Math.max(high, v)
    }
  return [low, high] as const
}

/** The legend's place (CHT-001): `auto` is at the bottom for two series or more, and for a pie. */
function legendOf(read: ChartRead, count: number): ChartSpec['legend'] {
  if (read.legend !== 'auto') return read.legend
  return read.type === 'pie' || count > 1 ? 'bottom' : 'none'
}

/** A formula's values across the domain, `count` of them, a value that is not finite none. */
export function sampleFormula(
  fn: (x: number) => number,
  [left, right]: readonly [number, number],
  count: number,
): [number, number | null][] {
  const n = Math.min(2000, Math.max(2, Math.round(count)))
  const points: [number, number | null][] = []
  for (let i = 0; i < n; i++) {
    const x = left + ((right - left) * i) / (n - 1)
    const y = fn(x)
    points.push([x, Number.isFinite(y) ? y : null])
  }
  return points
}

const DEFAULT_FORMULA_DOMAIN: [number, number] = [0, 1]

/**
 * What a chart draws (CHT-001, CHT-002): its series from its data, the axes they need, and what
 * in the data cannot be read. `table` is its CSV, from its body or its `src`; `formulas` its
 * compiled `f`, drawn through `samples` points each.
 */
export function chartSpec(
  read: ChartRead,
  data: { table?: ChartTable | undefined; formulas?: ChartFormulas | undefined; samples?: number },
): { spec: ChartSpec; problems: ChartProblem[] } {
  const problems: ChartProblem[] = []
  const written = {
    ...(read.domain ? { domain: read.domain } : {}),
    ...(read.range ? { range: read.range } : {}),
  }
  const base = {
    type: read.type,
    ...(read.xTitle === undefined ? {} : { xTitle: read.xTitle }),
    ...(read.yTitle === undefined ? {} : { yTitle: read.yTitle }),
    written,
  }
  const frame = (): ChartSpec => ({
    ...base,
    legend: 'none',
    series: [],
    empty: true,
    ...(read.type === 'pie'
      ? {}
      : {
          x: valueAxis(0, 1, { written: read.domain }),
          y: valueAxis(0, 1, { written: read.range }),
        }),
  })
  if (read.source === 'conflict') return { spec: frame(), problems }
  if (read.source === 'f') {
    const formulas = data.formulas
    if (!formulas) return { spec: frame(), problems }
    const domain = read.domain ?? DEFAULT_FORMULA_DOMAIN
    const series = formulas.fns.map((fn, index) => ({
      name: read.labels?.[index] ?? read.formulas[index] ?? '',
      points: sampleFormula(fn, domain, data.samples ?? 201),
    }))
    const [low, high] = extent(series, 1)
    return {
      spec: {
        ...base,
        type: 'line',
        legend: legendOf({ ...read, type: 'line' }, series.length),
        x: valueAxis(domain[0], domain[1], { written: domain }),
        y: valueAxis(low, high, { written: read.range }),
        series,
        smooth: true,
      },
      problems,
    }
  }
  const table = data.table
  if (!table || table.rows.length === 0) {
    if (read.source !== 'src' || table) problems.push({ code: 'chart-no-data', detail: '' })
    return { spec: frame(), problems }
  }
  const read_ = chartSeries(read, table)
  problems.push(...read_.problems)
  const { series, numericX } = read_
  const firsts = read_.categories
  const legend = legendOf(read, series.length)
  if (read.type === 'pie') {
    return {
      spec: { ...base, legend, categories: firsts, series },
      problems,
    }
  }
  const [low, high] = extent(series, 1)
  const y = valueAxis(low, high, { written: read.range, zero: read.type === 'bar' })
  if (numericX) {
    const [left, right] = extent(series, 0)
    return {
      spec: {
        ...base,
        legend,
        xName: read_.xName,
        x: valueAxis(left, right, { written: read.domain }),
        y,
        series,
      },
      problems,
    }
  }
  return { spec: { ...base, legend, categories: firsts, y, series }, problems }
}
