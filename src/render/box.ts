/**
 * How komas that are lines are drawn (INS-004, INS-010, INS-011), and the turn a drawn koma has
 * (RND-009).
 */
import { elementStyleValue } from '../core/lang/css/element-style'
import type { HeadShape, HeadSize, Route, Side } from '../core/lang/semantics/elements/koma-line'
import { curveControls, elbowPoints, type Point, smoothPieces } from '../core/model/connect'
import type { Box } from '../core/model/deck'
import { escapeHtml } from './html'

/** The turn, in degrees, of a koma as drawn (or as a drag has since set it). */
export const drawnTurn = (element: HTMLElement) =>
  Number.parseFloat(element.style.transform.match(/rotate\(([-\d.]+)deg\)/)?.[1] ?? '0')

/**
 * How many times its line's width a head is, both long and wide, at each size (INS-011), as
 * PowerPoint draws its small, medium and large heads.
 */
const HEAD_FACTORS: Record<HeadSize, number> = { sm: 2, md: 3, lg: 5 }
/** The width a head is measured from on a thinner line, 2 pt, so its head stays seen. */
const HEAD_BASE_MIN = 8 / 3
/** The width a line is drawn with before the page measures it: the theme's. */
export const LINE_WIDTH_GUESS = 3
/** How far back from its tip a stealth head's notch is, as a share of its length. */
const STEALTH_NOTCH = 2 / 3

/** How long and how wide a head of `size` is on a line `width` wide (INS-011). */
export const headExtent = (size: HeadSize, width: number) =>
  HEAD_FACTORS[size] * Math.max(width, HEAD_BASE_MIN)

const round = (value: number) => Math.round(value * 10) / 10
const points = (list: readonly (readonly [number, number])[]) =>
  list.map(([a, b]) => `${round(a)},${round(b)}`).join(' ')

/**
 * A head at the end (x, y) of a line coming from (fromX, fromY), in its shape and size (INS-011),
 * and where the line should stop so it does not poke through. As PowerPoint draws them, a
 * triangle, a stealth and an open arrow end at the point, filled, notched and as two strokes; a
 * dot and a diamond sit on it, centred.
 */
export function head(
  fromX: number,
  fromY: number,
  x: number,
  y: number,
  shape: HeadShape,
  extent: number,
  own: string,
  triangleBase?: Point,
) {
  const length = Math.hypot(x - fromX, y - fromY) || 1
  const [ux, uy] = [(x - fromX) / length, (y - fromY) / length]
  const back = (by: number) => [x - ux * by, y - uy * by] as const
  const across = ([bx, by]: readonly [number, number], half: number) =>
    [
      [bx + -uy * half, by + ux * half],
      [bx - -uy * half, by - ux * half],
    ] as const
  const mark = `class="line-head" data-head="${shape}"`
  if (shape === 'dot')
    return {
      drawn: `<circle ${mark} cx="${round(x)}" cy="${round(y)}" r="${round(extent / 2)}"/>`,
      stop: [x, y] as const,
    }
  if (shape === 'open') {
    const [left, right] = across(back(extent), extent / 2)
    return {
      drawn: `<polyline ${mark} points="${points([left, [x, y], right])}"${own}/>`,
      stop: [x, y] as const,
    }
  }
  if (shape === 'diamond') {
    const [left, right] = across([x, y], extent / 2)
    return {
      drawn: `<polygon ${mark} points="${points([back(-extent / 2), left, back(extent / 2), right])}"/>`,
      stop: [x, y] as const,
    }
  }
  const base = triangleBase ?? back(extent)
  const [left, right] = across(base, extent / 2)
  if (shape === 'stealth') {
    const notch = back(extent * STEALTH_NOTCH)
    return {
      drawn: `<polygon ${mark} points="${points([[x, y], left, notch, right])}"/>`,
      stop: notch,
    }
  }
  return {
    drawn: `<polygon ${mark} points="${points([[x, y], left, right])}"/>`,
    stop: base,
  }
}

/**
 * A line's thickness and dash as its `style` writes them (INS-004), for its stroke: a look the
 * element's `style` gives wins over its theme and its classes.
 */
export function lineStroke(css: string): string {
  return (['stroke-width', 'stroke-dasharray'] as const)
    .flatMap((property) => {
      const value = elementStyleValue(css, property)
      return value ? [`${property}:${value}`] : []
    })
    .join(';')
}

/** What a line's drawing needs besides its ends: its heads and its own stroke. */
export interface LineLook {
  arrow: NonNullable<Box['line']>['arrow']
  heads: { start: HeadShape; end: HeadShape }
  /** The size of the head at each end (INS-011). */
  sizes: { start: HeadSize; end: HeadSize }
  /**
   * The width the line is drawn with, which its heads' size follows (INS-011): the one its
   * `style` writes, else a guess until the page measures it (`sizeLineHeads`).
   */
  width?: number
  stroke: string
  /** Turning at right angles, or curving, rather than straight (INS-012). */
  route?: Route
  /** A curve through its points rather than straight from one to the next (INS-015). */
  smooth?: boolean
}

type Ends = {
  x1: number
  y1: number
  x2: number
  y2: number
  fromSide?: Side | undefined
  toSide?: Side | undefined
  /** The points it goes through, its ends first and last, when it has more than two (INS-015). */
  points?: readonly Point[] | undefined
}

/**
 * The points a line goes through, from its start to its end: a curved line's are the curve's
 * start, its two controls and its end, so its first and last legs give its heads their way.
 */
const pathOf = (ends: Ends, look: LineLook): Point[] =>
  ends.points
    ? [...ends.points]
    : look.route === 'elbow'
      ? elbowPoints(ends)
      : look.route === 'curve'
        ? curveControls(ends)
        : [
            [ends.x1, ends.y1],
            [ends.x2, ends.y2],
          ]

/**
 * A line's SVG, its ends given from the top left of its element (`w` by `h`), drawn past its
 * edges, with heads where it asks for them. An elbow line goes through the points its sides
 * give it (INS-012), its heads along its first and last legs; a curved line is one cubic curve,
 * its heads along the way it leaves and meets its ends.
 */
export function lineSvg(ends: Ends, look: LineLook, w: number, h: number): string {
  const own = look.stroke ? ` style="${escapeHtml(look.stroke)}"` : ''
  const path: [number, number][] = pathOf(ends, look).map(([x, y]) => [x, y])
  const along = [...path]
  // A smooth line's pieces, whose first and last controls give its heads their way (INS-015).
  const pieces = ends.points && look.smooth ? smoothPieces(path) : undefined
  let heads = ''
  const width = look.width ?? LINE_WIDTH_GUESS
  const last = path.length - 1
  if (look.arrow === 'end' || look.arrow === 'both') {
    const [fx, fy] = (pieces?.at(-1)?.[1] ?? path[last - 1]) as Point
    const [x, y] = path[last] as [number, number]
    const made = head(fx, fy, x, y, look.heads.end, headExtent(look.sizes.end, width), own)
    heads += made.drawn
    along[last] = [...made.stop]
  }
  if (look.arrow === 'start' || look.arrow === 'both') {
    const [fx, fy] = (pieces?.[0]?.[0] ?? path[1]) as Point
    const [x, y] = path[0] as [number, number]
    const made = head(fx, fy, x, y, look.heads.start, headExtent(look.sizes.start, width), own)
    heads += made.drawn
    along[0] = [...made.stop]
  }
  if (pieces) {
    // Its stroke stops behind its heads, each end's control moved with it so its way stays.
    const moved = (point: Point, by: Point, from: Point): Point => [
      point[0] + by[0] - from[0],
      point[1] + by[1] - from[1],
    ]
    const stroke = pieces.map((piece): [Point, Point, Point] => [...piece])
    const first = stroke[0] as [Point, Point, Point]
    first[0] = moved(first[0], along[0] as Point, path[0] as Point)
    const end = stroke.at(-1) as [Point, Point, Point]
    end[1] = moved(end[1], along[last] as Point, path[last] as Point)
    end[2] = along[last] as Point
    const d = (start: Point, list: readonly (readonly [Point, Point, Point])[]) =>
      `M${points([start])} ${list.map((piece) => `C${points(piece)}`).join(' ')}`
    return `<svg class="line-stroke" data-width="${round(width)}" width="${Math.max(w, 1)}" height="${Math.max(h, 1)}" overflow="visible" aria-hidden="true"><path class="line-hit" d="${d(path[0] as Point, pieces)}"/><path class="line-path" d="${d(along[0] as Point, stroke)}"${own}/>${heads}</svg>`
  }
  // A wide, unseen stroke along it, so a thin line is easy to take with the pointer.
  const curve = (at: [number, number][]) => `M${points(at.slice(0, 1))} C${points(at.slice(1))}`
  const drawn =
    look.route === 'curve' && path.length === 4
      ? `<path class="line-hit" d="${curve(path)}"/><path class="line-path" d="${curve(along)}"${own}/>`
      : path.length === 2
        ? `<line class="line-hit" x1="${round(ends.x1)}" y1="${round(ends.y1)}" x2="${round(ends.x2)}" y2="${round(ends.y2)}"/><line x1="${round(along[0]?.[0] ?? 0)}" y1="${round(along[0]?.[1] ?? 0)}" x2="${round(along[1]?.[0] ?? 0)}" y2="${round(along[1]?.[1] ?? 0)}"${own}/>`
        : `<polyline class="line-hit" points="${points(path)}"/><polyline class="line-path" points="${points(along)}"${own}/>`
  // An SVG with no width or height draws nothing, so a level or upright line gets one pixel.
  return `<svg class="line-stroke" data-width="${round(width)}" width="${Math.max(w, 1)}" height="${Math.max(h, 1)}" overflow="visible" aria-hidden="true">${drawn}${heads}</svg>`
}

/** A line's points from its top left (`x`, `y`), as its mark writes them (INS-015). */
const pointsFrom = (list: readonly Point[], x: number, y: number) =>
  list.map(([px, py]) => `${round(px - x)},${round(py - y)}`).join(' ')

/** A line's points as its mark has them (INS-015), or undefined for a line of two ends. */
export function markedPoints(element: HTMLElement): Point[] | undefined {
  const written = element.dataset.points
  if (!written) return undefined
  const read = written.split(' ').map((pair) => pair.split(',').map(Number) as [number, number])
  return read.length >= 2 && read.every((pair) => pair.length === 2 && pair.every(Number.isFinite))
    ? read
    : undefined
}

/** The shape of the head drawn at each end, or `none`, for the PowerPoint line (INS-011). */
const drawnHeads = (look: LineLook) =>
  [
    look.arrow === 'start' || look.arrow === 'both' ? look.heads.start : 'none',
    look.arrow === 'end' || look.arrow === 'both' ? look.heads.end : 'none',
  ].join(' ')

/**
 * What a drawn line carries for the page to place it once its boxes are drawn (INS-010), and
 * for the canvas to find its ends: its ends from its top left, and, when an end is connected, the
 * boxes and the sides it was written with, its ends on the page and its look.
 */
function lineMarks(
  line: NonNullable<Box['line']>,
  layout: { x?: number | undefined; y?: number | undefined },
  look: LineLook,
): string {
  const x = layout.x ?? 0
  const y = layout.y ?? 0
  const ends = [line.x1 - x, line.y1 - y, line.x2 - x, line.y2 - y].map(round).join(' ')
  const marks = [
    ` data-ends="${ends}"`,
    ` data-heads="${drawnHeads(look)}"`,
    ` data-head-sizes="${look.sizes.start} ${look.sizes.end}"`,
  ]
  if (look.route) marks.push(` data-route="${look.route}"`)
  // A line through more points carries them, for the canvas's grips and PowerPoint (INS-015).
  if (line.points) marks.push(` data-points="${pointsFrom(line.points, x, y)}"`)
  if (line.points && look.smooth) marks.push(' data-smooth=""')
  if (line.fromSide || line.toSide)
    marks.push(` data-sides="${line.fromSide ?? '-'} ${line.toSide ?? '-'}"`)
  if (line.labelAt !== undefined) marks.push(` data-label-at="${round(line.labelAt * 100)}"`)
  if (line.labelSide !== undefined) marks.push(` data-label-side="${line.labelSide}"`)
  if (line.from || line.to) {
    const placed = {
      ...look,
      x1: line.x1,
      y1: line.y1,
      x2: line.x2,
      y2: line.y2,
      ...(line.from ? { from: line.from } : {}),
      ...(line.to ? { to: line.to } : {}),
    }
    marks.push(` data-connect="${escapeHtml(JSON.stringify(placed))}"`)
  } else if (look.arrow !== 'none') {
    // Its heads follow the width it is drawn with, which the page measures (INS-011).
    marks.push(` data-look="${escapeHtml(JSON.stringify(look))}"`)
  }
  return marks.join('')
}

/**
 * A line (INS-004): an SVG over the rectangle around its ends, drawn past its edges, with heads
 * where it asks for them in the shapes its class or `style` gives (INS-011). Its look comes
 * from its theme, then its classes (INS-005), then the
 * thickness and dash its `style` writes (`stroke`).
 */
export function renderLine(
  box: Pick<Box, 'line' | 'layout'>,
  open: string,
  look: LineLook,
  labelHtml = '',
): string {
  const line = box.line as NonNullable<Box['line']>
  const x = box.layout.x ?? 0
  const y = box.layout.y ?? 0
  const ends = {
    x1: line.x1 - x,
    y1: line.y1 - y,
    x2: line.x2 - x,
    y2: line.y2 - y,
    fromSide: line.fromSide,
    toSide: line.toSide,
    ...(line.points ? { points: line.points.map(([px, py]): Point => [px - x, py - y]) } : {}),
  }
  const svg = lineSvg(ends, look, box.layout.w ?? 0, box.layout.h ?? 0)
  const label = labelHtml ? `<div class="line-label" data-line-label>${labelHtml}</div>` : ''
  return `${open.replace(/>$/, `${lineMarks(line, box.layout, look)}>`)}${svg}${label}</div>`
}
