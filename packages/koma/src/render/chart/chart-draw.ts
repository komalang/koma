/**
 * Charts drawn as SVG (CHT-003), loaded only when a deck has one (`chart.ts`): axes, ticks, legend and series, laid out for the size the chart
 * is drawn at and the size of its text. Their look is the theme's: series take
 * `--koma-chart-1` to `--koma-chart-6` in turn (the Okabe–Ito palette where a theme writes
 * none), axes and text the colour of the text around them (slide.css). The page draws each chart
 * again once it is laid out (`drawCharts`), as it draws curves, so a chart inside another element
 * or resized is drawn for its size, and a chart of formulas through about a point a pixel across.
 */
import DOMPurify from 'dompurify'
import type { ChartFormulas } from '../../core/lang/semantics/charts/chart'
import {
  type ChartSpec,
  chartSpec,
  sampleFormula,
  tickText,
  type ValueAxis,
} from '../../core/lang/semantics/charts/chart-spec'
import { readDefinitions } from '../../core/lang/semantics/charts/formula'
import { curveFormula } from '../../core/lang/semantics/charts/koma-curve'
import './chart.css'
import { escapeHtml } from '../html'
import { chartInputOf } from './chart-inputs'
import type { ChartInput, ChartTitles } from './chart-types'

/** How many series colours a theme gives; the next series takes the first again. */
export const CHART_COLOURS = 6

/** The size the chart's text is guessed at before the page has styled it, in px. */
const TEXT_GUESS = 24
/** The size a chart is drawn at before it is laid out. */
const SIZE_GUESS = { w: 600, h: 360 }

/** A length as the SVG writes it; never a value that is not finite. */
const r1 = (n: number) => (Number.isFinite(n) ? Math.round(n * 10) / 10 : 0)
/** About how wide a text is, in its own size: the page draws it again once it is styled. */
const widthOf = (text: string, size: number) =>
  [...text].reduce((sum, c) => sum + (/[　-鿿＀-￯]/.test(c) ? 1 : 0.58), 0) * size
/** A tick label as type sets it: its minus signs true minus signs (U+2212), not hyphens. */
const minus = (text: string) => text.replace(/-/g, '\u2212')
const label = (x: number, y: number, text: string, anchor: string, extra = '') =>
  `<text x="${r1(x)}" y="${r1(y)}" text-anchor="${anchor}"${extra}>${escapeHtml(text)}</text>`

/** The series a colour is drawn for, 1 to 6. */
const seriesMark = (index: number) => ` data-series="${(index % CHART_COLOURS) + 1}"`

interface Area {
  left: number
  top: number
  right: number
  bottom: number
}

/** The legend's entries in a row or a column, each a swatch and a name. */
function legendSvg(
  names: readonly string[],
  place: ChartSpec['legend'],
  area: { w: number; h: number },
  size: number,
  pad: number,
): string {
  if (place === 'none' || names.length === 0) return ''
  const swatch = size * 0.75
  const gap = size * 0.4
  const entry = (name: string, index: number, x: number, y: number) =>
    `<g class="chart-legend-entry"${seriesMark(index)}><rect class="chart-swatch" x="${r1(x)}" y="${r1(y - swatch / 2)}" width="${r1(swatch)}" height="${r1(swatch)}"/>${label(x + swatch + gap, y + size * 0.35, name, 'start')}</g>`
  if (place === 'right') {
    const width = Math.max(...names.map((n) => widthOf(n, size))) + swatch + gap
    const x = area.w - pad - width
    const top = area.h / 2 - ((names.length - 1) * size * 1.4) / 2
    return `<g class="chart-legend">${names.map((n, i) => entry(n, i, x, top + i * size * 1.4)).join('')}</g>`
  }
  const widths = names.map((n) => swatch + gap + widthOf(n, size))
  const total = widths.reduce((a, b) => a + b, 0) + (names.length - 1) * size
  const y = place === 'top' ? pad + size * 0.6 : area.h - pad - size * 0.6
  let x = Math.max(pad, (area.w - total) / 2)
  return `<g class="chart-legend">${names
    .map((n, i) => {
      const made = entry(n, i, x, y)
      x += (widths[i] ?? 0) + size
      return made
    })
    .join('')}</g>`
}

const legendRoom = (spec: ChartSpec, names: readonly string[], size: number) => {
  if (spec.legend === 'none' || names.length === 0) return { top: 0, bottom: 0, right: 0 }
  if (spec.legend === 'right')
    return {
      top: 0,
      bottom: 0,
      right: Math.max(...names.map((n) => widthOf(n, size))) + size * 1.6,
    }
  return spec.legend === 'top'
    ? { top: size * 1.8, bottom: 0, right: 0 }
    : { top: 0, bottom: size * 1.8, right: 0 }
}

/** A pie: its slices from the top, clockwise, in the series colours in turn. */
function pieSvg(spec: ChartSpec, area: Area): string {
  const values = (spec.series[0]?.points ?? []).map(([, v]) => (v !== null && v > 0 ? v : 0))
  const total = values.reduce((a, b) => a + b, 0)
  const cx = (area.left + area.right) / 2
  const cy = (area.top + area.bottom) / 2
  const radius = Math.max(0, Math.min(area.right - area.left, area.bottom - area.top) / 2)
  if (total <= 0 || radius <= 0) return ''
  let angle = -Math.PI / 2
  return values
    .map((value, index) => {
      if (value <= 0) return ''
      const turn = (value / total) * Math.PI * 2
      const end = angle + turn
      const at = (a: number) => `${r1(cx + radius * Math.cos(a))},${r1(cy + radius * Math.sin(a))}`
      const made =
        value === total
          ? `<circle class="chart-fill chart-slice"${seriesMark(index)} cx="${r1(cx)}" cy="${r1(cy)}" r="${r1(radius)}"/>`
          : `<path class="chart-fill chart-slice"${seriesMark(index)} d="M${r1(cx)},${r1(cy)}L${at(angle)}A${r1(radius)},${r1(radius)} 0 ${turn > Math.PI ? 1 : 0} 1 ${at(end)}Z"/>`
      angle = end
      return made
    })
    .join('')
}

/** Lines through a series' points, broken where a point has no value. */
function runsPath(points: readonly (readonly [number, number] | null)[]): string {
  let d = ''
  let open = false
  for (const point of points) {
    if (!point) {
      open = false
      continue
    }
    d += `${open ? 'L' : 'M'}${r1(point[0])},${r1(point[1])}`
    open = true
  }
  return d
}

/**
 * A title's HTML made safe to put in the drawing: the page's own text and math, nothing that runs
 * or fetches (ADR-0008).
 */
const cleanTitle = (html: string) =>
  DOMPurify.sanitize(html, { USE_PROFILES: { html: true, svg: true, svgFilters: true } })

/** How many charts have been drawn, so each cuts its marks by a path of its own. */
let clips = 0

/** A chart's SVG, `w` by `h`, its text `size` px (CHT-003). */
export function chartSvg(
  spec: ChartSpec,
  w: number,
  h: number,
  size = TEXT_GUESS,
  /** The axis titles written with math, drawn as the page draws text (CHT-001). */
  titles: ChartTitles = {},
): string {
  const pad = size * 0.4
  const names = spec.type === 'pie' ? (spec.categories ?? []) : spec.series.map((s) => s.name)
  const room = legendRoom(spec, names, size)
  const legend = legendSvg(names, spec.legend, { w, h }, size, pad)
  const open = `<svg class="koma-chart-svg" data-series-count="${spec.series.length}" data-w="${r1(w)}" data-h="${r1(h)}" data-size="${r1(size)}" width="${r1(Math.max(w, 1))}" height="${r1(Math.max(h, 1))}" viewBox="0 0 ${r1(Math.max(w, 1))} ${r1(Math.max(h, 1))}" role="img"${spec.series.length ? '' : ' aria-hidden="true"'}>`
  if (spec.type === 'pie') {
    const area = {
      left: pad,
      top: pad + room.top,
      right: w - pad - room.right,
      bottom: h - pad - room.bottom,
    }
    return `${open}${pieSvg(spec, area)}${legend}</svg>`
  }
  const y = spec.y as ValueAxis
  const yLabels = y.ticks.map((t) => tickText(t, y.step))
  const yTitle = spec.yTitle ? size * 1.5 : 0
  const xTitle = spec.xTitle ? size * 1.5 : 0
  const left = pad + yTitle + Math.max(...yLabels.map((t) => widthOf(t, size)), 0) + size * 0.5
  const area: Area = {
    left,
    top: pad + room.top + size * 0.5,
    right: Math.max(left + 1, w - pad - room.right - size * 0.5),
    bottom: Math.max(pad + room.top + size, h - pad - room.bottom - xTitle - size * 1.6),
  }
  // Where a value lies along an axis, as a share of it: halves, so ends far apart stay finite.
  const share = (axis: ValueAxis, v: number) =>
    (v / 2 - axis.min / 2) / (axis.max / 2 - axis.min / 2 || 1)
  const yAt = (v: number) => area.bottom - share(y, v) * (area.bottom - area.top)
  const count = spec.categories?.length ?? 0
  const band = count ? (area.right - area.left) / count : 0
  const xAt = spec.x
    ? (v: number) => {
        const x = spec.x as ValueAxis
        return area.left + share(x, v) * (area.right - area.left)
      }
    : (index: number) => area.left + band * (index + 0.5)
  // Publication-style axes (CHT-003): ticks point inward; numeric x–y plots are boxed with ticks
  // mirrored on the top and right, categorical ones keep an L of two spines.
  const tick = size * 0.32
  const boxed = spec.x !== undefined
  const [L, T, R, B] = [area.left, area.top, area.right, area.bottom].map(r1) as [
    number,
    number,
    number,
    number,
  ]
  let axes = boxed
    ? `<path class="chart-axis" data-frame="box" d="M${L},${T}H${R}V${B}H${L}Z"/>`
    : `<path class="chart-axis" data-frame="l" d="M${L},${T}V${B}H${R}"/>`
  const tickPath = (d: string) => `<path class="chart-axis chart-tick" d="${d}"/>`
  // A tick on a spine that crosses its own adds nothing but a doubled stroke at the corner.
  const onSpine = (at: number, ends: readonly number[]) =>
    ends.some((end) => Math.abs(at - end) < 0.5)
  let text = ''
  for (const [i, t] of y.ticks.entries()) {
    const at = r1(yAt(t))
    if (!onSpine(at, boxed ? [T, B] : [B])) {
      axes += tickPath(`M${L},${at}H${r1(area.left + tick)}`)
      if (boxed) axes += tickPath(`M${R},${at}H${r1(area.right - tick)}`)
    }
    text += label(area.left - size * 0.35, at + size * 0.35, minus(yLabels[i] ?? ''), 'end')
  }
  const xLabelY = area.bottom + size * 1.15
  if (spec.x) {
    const x = spec.x
    for (const t of x.ticks) {
      const at = r1(xAt(t))
      if (!onSpine(at, [L, R])) {
        axes += tickPath(`M${at},${B}V${r1(area.bottom - tick)}`)
        axes += tickPath(`M${at},${T}V${r1(area.top + tick)}`)
      }
      text += label(at, xLabelY, minus(tickText(t, x.step)), 'middle')
    }
  } else {
    // Labels too wide for their items are shown every few, so none is drawn over the next.
    const names = (spec.categories ?? []).map((name) => name.replace(/\s+/g, ' '))
    const widest = Math.max(0, ...names.map((name) => widthOf(name, size))) + size * 0.5
    const every = band > 0 ? Math.max(1, Math.ceil(widest / band)) : 1
    for (const [index, name] of names.entries())
      if (index % every === 0) text += label(xAt(index), xLabelY, name, 'middle')
  }
  // A title with math is the page's own text in the drawing, its math drawn as elsewhere.
  const html = (axis: 'x' | 'y', x: number, y: number, width: number, inner: string, turn = '') =>
    `<foreignObject class="chart-title" data-axis="${axis}" x="${r1(x)}" y="${r1(y)}" width="${r1(width)}" height="${r1(size * 1.6)}"${turn}><div xmlns="http://www.w3.org/1999/xhtml" class="chart-title-html">${cleanTitle(inner)}</div></foreignObject>`
  if (spec.xTitle) {
    const middle = (area.left + area.right) / 2
    text += titles.x
      ? html('x', area.left, xLabelY + size * 0.6, area.right - area.left, titles.x)
      : label(middle, xLabelY + size * 1.5, spec.xTitle, 'middle', ' class="chart-title"')
  }
  if (spec.yTitle) {
    const cx = pad + size * 0.75
    const cy = (area.top + area.bottom) / 2
    const turn = ` transform="rotate(-90 ${r1(cx)} ${r1(cy)})"`
    const length = area.bottom - area.top
    text += titles.y
      ? html('y', cx - length / 2, cy - size * 0.8, length, titles.y, turn)
      : label(cx, cy, spec.yTitle, 'middle', ` class="chart-title"${turn}`)
  }
  let marks = ''
  const clip = (v: number) => Math.min(Math.max(v, y.min), y.max)
  if (spec.type === 'bar') {
    const n = Math.max(1, spec.series.length)
    const inner = band * 0.8
    const each = inner / n
    const base = yAt(clip(0))
    for (const [s, one] of spec.series.entries())
      for (const [index, value] of one.points) {
        if (value === null) continue
        const top = yAt(clip(value))
        const x = area.left + band * index + (band - inner) / 2 + each * s
        marks += `<rect class="chart-fill chart-bar"${seriesMark(s)} x="${r1(x)}" y="${r1(Math.min(top, base))}" width="${r1(Math.max(each * 0.92, 0.5))}" height="${r1(Math.abs(base - top))}"/>`
      }
  } else {
    for (const [s, one] of spec.series.entries()) {
      const points = one.points.map(([x, v]) => (v === null ? null : ([xAt(x), yAt(v)] as const)))
      if (spec.type === 'line')
        marks += `<path class="chart-line"${seriesMark(s)} d="${runsPath(points)}"/>`
      if (spec.type === 'scatter' || (spec.type === 'line' && !spec.smooth && points.length <= 40))
        for (const point of points)
          if (point)
            marks += `<circle class="chart-fill chart-point"${seriesMark(s)} cx="${r1(point[0])}" cy="${r1(point[1])}" r="${r1(size * (spec.type === 'scatter' ? 0.25 : 0.18))}"/>`
    }
  }
  // What lies past the axes' ends is cut off, as a range written narrower than the data asks.
  // Bars stop at the frame; lines and points bleed past it by about a point's width, so a curve
  // along an end is not cut in half there. The frame is drawn over them.
  const id = `chart-clip-${++clips}`
  const bleed = spec.type === 'bar' ? 0 : size * 0.3
  const clipPath = `<clipPath id="${id}"><rect x="${r1(area.left - bleed)}" y="${r1(area.top - bleed)}" width="${r1(area.right - area.left + bleed * 2)}" height="${r1(area.bottom - area.top + bleed * 2)}"/></clipPath>`
  return `${open}<defs>${clipPath}</defs><g class="chart-marks" clip-path="url(#${id})">${marks}</g>${axes}${text}${legend}</svg>`
}

/** What a drawn chart carries so the page can draw it again at its size. */
interface Carried {
  spec: ChartSpec
  /** Its axis titles written with math, as HTML. */
  titles?: ChartTitles
  /** Its formulas, to be drawn again through a point a pixel across. */
  programs?: ChartFormulas['programs']
}

/** The formulas a chart carries, compiled again with the functions they reach (LANG-031). */
function compiled(programs: ChartFormulas['programs'] | undefined): ChartFormulas | undefined {
  if (!programs) return undefined
  const fns: ((x: number) => number)[] = []
  for (const program of programs) {
    const made = curveFormula(program.f, readDefinitions(program.d).definitions)
    if (!('fn' in made)) return undefined
    fns.push(made.fn)
  }
  return { fns, programs }
}

/** What a chart draws, from what reading it gave (CHT-001). */
function carriedOf(input: ChartInput): Carried {
  const formulas = compiled(input.programs)
  const { spec } = chartSpec(input.read, { table: input.table, formulas, samples: 201 })
  return {
    spec,
    ...(input.titles ? { titles: input.titles } : {}),
    ...(formulas ? { programs: formulas.programs } : {}),
  }
}

/** A chart's drawing at the size it is given, and what draws it again (CHT-003). */
export function drawnChart(
  input: ChartInput,
  key: string,
  size: { w?: number | undefined; h?: number | undefined } = {},
): string {
  const carried = carriedOf(input)
  const w = size.w ?? SIZE_GUESS.w
  const h = size.h ?? SIZE_GUESS.h
  return `<div class="koma-chart" data-chart-key="${escapeHtml(key)}" data-chart="${escapeHtml(JSON.stringify(drawnSpec(carried)))}">${chartSvg(carried.spec, w, h, undefined, carried.titles)}</div>`
}

/** What a drawn chart says of itself for PowerPoint to read (CHT-004): no titles' HTML. */
const drawnSpec = (carried: Carried) => ({
  spec: carried.spec,
  ...(carried.programs ? { programs: carried.programs } : {}),
})

/** The chart's series again through about a point a pixel across `width` (CHT-003). */
function resampled(carried: Carried, width: number): ChartSpec {
  const { spec, programs } = carried
  if (!spec.smooth || !programs || !spec.x) return spec
  const domain: [number, number] = spec.written.domain ?? [spec.x.min, spec.x.max]
  const series = spec.series.map((one, index) => {
    const program = programs[index]
    if (!program) return one
    const compiled = curveFormula(program.f, readDefinitions(program.d).definitions)
    return 'fn' in compiled
      ? { ...one, points: sampleFormula(compiled.fn, domain, Math.ceil(width) + 1) }
      : one
  })
  return { ...spec, series }
}

/**
 * Draws again each chart under `root` whose drawn size or text size is not the one it was drawn
 * for (CHT-003).
 */
export function drawCharts(root: ParentNode) {
  for (const holder of root.querySelectorAll<HTMLElement>('.koma-chart[data-chart-key]')) {
    // Only a chart the page wrote is drawn, from what it read; any other is left as it is.
    const input = chartInputOf(holder.dataset.chartKey)
    if (!input) continue
    let svg = holder.querySelector<SVGSVGElement>(':scope > svg.koma-chart-svg')
    // A chart written before its drawing was loaded is drawn now.
    if (!svg) {
      const carried = carriedOf(input)
      holder.dataset.chart = JSON.stringify(drawnSpec(carried))
      holder.innerHTML = chartSvg(
        carried.spec,
        SIZE_GUESS.w,
        SIZE_GUESS.h,
        undefined,
        carried.titles,
      )
      svg = holder.querySelector<SVGSVGElement>(':scope > svg.koma-chart-svg')
      if (!svg) continue
    }
    const w = holder.clientWidth
    const h = holder.clientHeight
    if (w === 0 || h === 0) continue
    const size = Number.parseFloat(getComputedStyle(holder).fontSize) || TEXT_GUESS
    if (
      Number(svg.dataset.w) === r1(w) &&
      Number(svg.dataset.h) === r1(h) &&
      Number(svg.dataset.size) === r1(size)
    )
      continue
    const carried = carriedOf(input)
    // The titles as drawn now: their math may have been drawn since they were first written.
    const drawn = (axis: 'x' | 'y') =>
      svg?.querySelector(`foreignObject[data-axis="${axis}"] > .chart-title-html`)?.innerHTML ??
      carried.titles?.[axis]
    const x = drawn('x')
    const y = drawn('y')
    const titles = { ...(x ? { x } : {}), ...(y ? { y } : {}) }
    svg.outerHTML = chartSvg(resampled(carried, w), w, h, size, titles)
  }
}
