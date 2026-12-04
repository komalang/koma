/**
 * Curves drawn from a formula (LANG-031): an SVG path through the formula's points, in runs that
 * break where it has no value, over the area between them and the baseline when it is filled. A triangle joins the shortened stroke to its original tip;
 * the other heads use the end direction (INS-011). Their look is a line's: colour, width
 * and dash come from the same classes and `style`.
 *
 * The page draws each curve again once it is laid out, at the size it is drawn and with the width
 * its stroke is drawn with, so a curve inside another element, or one resized, is drawn through
 * a point about every pixel across.
 */
import { readDefinitions } from '../../core/lang/semantics/charts/formula'
import {
  baselineY,
  type CurveFill,
  type CurvePoint,
  curveFormula,
  DEFAULT_DOMAIN,
  fillRings,
  sampleCurve,
} from '../../core/lang/semantics/charts/koma-curve'
import type { CurveData } from '../../core/model/box'
import { head, headExtent, LINE_WIDTH_GUESS, type LineLook } from '../box'
import { escapeHtml } from '../html'

const round = (value: number) => Math.round(value * 10) / 10

/** A run as SVG path data. */
const pathData = (runs: readonly (readonly CurvePoint[])[]) =>
  runs
    .filter((run) => run.length > 0)
    .map(
      (run) =>
        `M${run.map(([x, y]) => `${round(x)},${round(y)}`).join(run.length > 1 ? 'L' : '')}${run.length === 1 ? 'l0,0' : ''}`,
    )
    .join('')

/** Path data read back into its runs. */
export function runsOf(d: string): CurvePoint[][] {
  return d
    .split('M')
    .filter(Boolean)
    .map((run) =>
      run
        .replace(/l0,0$/, '')
        .split('L')
        .map((pair) => pair.split(',').map(Number) as [number, number])
        .filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y)),
    )
    .filter((run) => run.length > 0)
}

/** The point before the end of a run that is not the end itself, for the way it ends. */
function before(run: readonly CurvePoint[], fromEnd: boolean): CurvePoint | undefined {
  const tip = (fromEnd ? run.at(-1) : run[0]) as CurvePoint
  const order = fromEnd ? [...run].reverse() : run
  return order.find(([x, y]) => x !== tip[0] || y !== tip[1])
}

/** A run with `by` of its length taken off one end, where a head stands instead. */
function trimmed(run: readonly CurvePoint[], by: number, atEnd: boolean): CurvePoint[] {
  const points = atEnd ? [...run].reverse() : [...run]
  let left = by
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1] as CurvePoint
    const [bx, by_] = points[i] as CurvePoint
    const leg = Math.hypot(bx - ax, by_ - ay)
    if (leg >= left) {
      const share = leg ? left / leg : 0
      const rest: CurvePoint[] = [
        [ax + (bx - ax) * share, ay + (by_ - ay) * share],
        ...points.slice(i),
      ]
      return atEnd ? rest.reverse() : rest
    }
    left -= leg
  }
  return [points.at(-1) as CurvePoint]
}

/** Replaces the ends hidden by PowerPoint’s native triangles with chords aimed at the tips. */
export function curveWithHeadChords(
  runs: readonly (readonly CurvePoint[])[],
  span: { start?: number; end?: number },
): CurvePoint[][] {
  const drawn = runs.map((run) => [...run])
  const last = drawn.length - 1
  const firstPoint = drawn[0]?.[0]
  const lastPoint = drawn[last]?.at(-1)
  const tail = drawn[last]
  if (span.end !== undefined && tail?.length) drawn[last] = trimmed(tail, span.end, true)
  const first = drawn[0]
  if (span.start !== undefined && first?.length) drawn[0] = trimmed(first, span.start, false)
  if (span.start !== undefined && firstPoint) drawn[0]?.unshift(firstPoint)
  if (span.end !== undefined && lastPoint) drawn[last]?.push(lastPoint)
  return drawn
}

/** How a curve is painted besides its line's look (LANG-031): its fill, and whether it has a line. */
export interface CurvePaint {
  fill?: CurveFill | undefined
  range: readonly [number, number]
  stroke?: false | undefined
}

/** The fill under a curve, drawn behind its line: a path through each run closed at its baseline. */
function fillPath(runs: readonly (readonly CurvePoint[])[], paint: CurvePaint, h: number): string {
  const fill = paint.fill
  if (!fill) return ''
  const rings = fillRings(runs, baselineY(fill.baseline, paint.range, h))
  if (!rings.length) return ''
  const opacity = fill.opacity === undefined ? '' : `;fill-opacity:${fill.opacity}`
  return `<path class="curve-fill" d="${pathData(rings)}" style="fill:${escapeHtml(fill.color)}${opacity}"/>`
}

/** A curve's SVG, `w` by `h`, drawn past its edges, with its heads and fill (LANG-031). */
export function curveSvg(
  runs: readonly (readonly CurvePoint[])[],
  look: LineLook,
  w: number,
  h: number,
  paint?: CurvePaint,
): string {
  const filled = paint ? fillPath(runs, paint, h) : ''
  if (paint?.stroke === false)
    return `<svg class="line-stroke" data-width="0" data-no-stroke width="${Math.max(w, 1)}" height="${Math.max(h, 1)}" overflow="visible" aria-hidden="true">${filled}<path class="line-hit" d="${pathData(runs)}"/></svg>`
  const own = look.stroke ? ` style="${escapeHtml(look.stroke)}"` : ''
  const width = look.width ?? LINE_WIDTH_GUESS
  const along = runs.map((run) => [...run])
  let heads = ''
  const addHead = (end: boolean) => {
    const index = end ? along.length - 1 : 0
    const edge = end ? 'end' : 'start'
    const source = runs[index]
    const remaining = along[index]
    const tip = end ? source?.at(-1) : source?.[0]
    if (!source || !remaining || !tip || source.length < 2) return
    const [x, y] = tip
    const shape = look.heads[edge]
    const extent = headExtent(look.sizes[edge], width)
    const shortened = shape === 'triangle' ? trimmed(remaining, extent, end) : undefined
    const base = end ? shortened?.at(-1) : shortened?.[0]
    const joint = base && (base[0] !== x || base[1] !== y) ? base : undefined
    const [fx, fy] = joint ?? before(source, end) ?? [x + (end ? -1 : 1), y]
    const made = head(fx, fy, x, y, shape, extent, own, joint)
    heads += made.drawn
    along[index] =
      shortened ?? trimmed(remaining, Math.hypot(x - made.stop[0], y - made.stop[1]), end)
  }
  if (look.arrow === 'end' || look.arrow === 'both') addHead(true)
  if (look.arrow === 'start' || look.arrow === 'both') addHead(false)
  return `<svg class="line-stroke" data-width="${round(width)}" width="${Math.max(w, 1)}" height="${Math.max(h, 1)}" overflow="visible" aria-hidden="true">${filled}<path class="line-hit" d="${pathData(runs)}"/><path class="line-path" d="${pathData(along)}"${own}/>${heads}</svg>`
}

/** How a curve's model says it is painted (LANG-031). */
const paintOf = (curve: CurveData): CurvePaint => ({
  range: curve.range,
  ...(curve.fill ? { fill: curve.fill } : {}),
  ...(curve.stroke === false ? { stroke: false as const } : {}),
})

/**
 * What a drawn curve carries to be drawn again (LANG-031): its formula, functions, range and
 * paint.
 */
const marks = (curve: CurveData, look: LineLook) => {
  const [left, right] = curve.domain
  const domain =
    left === DEFAULT_DOMAIN[0] && right === DEFAULT_DOMAIN[1] ? {} : { domain: curve.domain }
  const program = { ...curve.program, ...domain, ...paintOf(curve) }
  return ` data-curve="${escapeHtml(JSON.stringify(program))}" data-look="${escapeHtml(JSON.stringify(look))}"`
}

/** A curve's element, opened by `open`, with its SVG at the size its layout gives it. */
export function renderCurve(
  curve: CurveData,
  layout: { w?: number | undefined; h?: number | undefined },
  open: string,
  look: LineLook,
): string {
  const svg = curveSvg(curve.runs, look, layout.w ?? 0, layout.h ?? 0, paintOf(curve))
  return `${open.replace(/>$/, `${marks(curve, look)}>`)}${svg}</div>`
}

/** The width a curve is drawn with, as its page styles it, or undefined before it is styled. */
function drawnWidth(element: HTMLElement): number | undefined {
  const stroke = element.querySelector<SVGElement>(':scope > svg.line-stroke .line-path')
  const width = stroke ? Number.parseFloat(getComputedStyle(stroke).strokeWidth) : Number.NaN
  return Number.isFinite(width) && width > 0 ? width : undefined
}

/**
 * Draws again each curve under `root` whose drawn size or stroke width is not the one it was
 * drawn for: through a point about every pixel across its drawn width, with heads the size
 * its width gives them (LANG-031, INS-011).
 */
export function drawCurves(root: ParentNode) {
  for (const element of root.querySelectorAll<HTMLElement>('.slide .koma.curve[data-curve]')) {
    const svg = element.querySelector<SVGSVGElement>(':scope > svg.line-stroke')
    if (!svg) continue
    const w = element.offsetWidth
    const h = element.offsetHeight
    const width = drawnWidth(element)
    const same =
      Number(svg.getAttribute('width')) === Math.max(w, 1) &&
      Number(svg.getAttribute('height')) === Math.max(h, 1) &&
      (width === undefined || Number(svg.dataset.width) === round(width))
    if (same || (w === 0 && h === 0)) continue
    let program: {
      f: string
      d: Record<string, string>
      domain?: [number, number]
      range: [number, number]
      fill?: CurveFill
      stroke?: false
    }
    let look: LineLook
    try {
      program = JSON.parse(element.dataset.curve ?? '')
      look = JSON.parse(element.dataset.look ?? '')
    } catch {
      continue
    }
    const compiled = curveFormula(program.f, readDefinitions(program.d ?? {}).definitions)
    if (!('fn' in compiled)) continue
    const runs = sampleCurve(compiled.fn, w, h, program.range, program.domain)
    svg.outerHTML = curveSvg(runs, width === undefined ? look : { ...look, width }, w, h, program)
  }
}
