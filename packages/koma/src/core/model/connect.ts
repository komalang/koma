/**
 * Where a line connected to boxes meets them (INS-010): at the middle of the side that faces the
 * other end, or of the side `from-side` or `to-side` names. Pure geometry in logical pixels,
 * shared by the model, the drawing on the page and the PowerPoint connector.
 */
import type { LineTarget, Side } from '../lang/semantics/elements/koma-line'

export interface Rect {
  x: number
  y: number
  w: number
  h: number
  /**
   * The outline a shape draws inside its rectangle (LANG-041): an ellipse, or a rectangle with
   * corners of this radius. A line's end placed along a side stops on it.
   */
  outline?: { kind: 'ellipse' } | { kind: 'rect'; radius: number }
}

export type Point = readonly [number, number]

const centre = (r: Rect): Point => [r.x + r.w / 2, r.y + r.h / 2]

/** A place on a side of a box: its middle, or `at` of the way from its top or left end. */
function sidePoint(r: Rect, side: Side, at = 0.5): Point {
  const across = side === 'top' || side === 'bottom'
  // Along the side, and how far in from it the outline is there (0 on a straight edge).
  const along = across ? r.w * at : r.h * at
  const length = across ? r.w : r.h
  const depth = across ? r.h : r.w
  const inset = outlineInset(r.outline, along, length, depth)
  if (side === 'top') return [r.x + along, r.y + inset]
  if (side === 'bottom') return [r.x + along, r.y + r.h - inset]
  if (side === 'left') return [r.x + inset, r.y + along]
  return [r.x + r.w - inset, r.y + along]
}

/**
 * How far in from a side of its rectangle a shape's outline is, `along` that side of `length`,
 * the rectangle being `depth` across: the ellipse's curve, or a rounded corner's arc (LANG-041).
 */
function outlineInset(
  outline: Rect['outline'],
  along: number,
  length: number,
  depth: number,
): number {
  if (!outline) return 0
  if (outline.kind === 'ellipse') {
    const a = length / 2
    const b = depth / 2
    if (a <= 0) return 0
    const t = (along - a) / a
    return b - b * Math.sqrt(Math.max(0, 1 - t * t))
  }
  const radius = Math.min(outline.radius, length / 2, depth / 2)
  const from = Math.min(along, length - along)
  if (radius <= 0 || from >= radius) return 0
  const d = radius - from
  return radius - Math.sqrt(Math.max(0, radius * radius - d * d))
}

/** The side of a box that faces a point: the one its direction from the centre leaves through. */
export function sideToward(r: Rect, [px, py]: Point): Side {
  const [cx, cy] = centre(r)
  const dx = (px - cx) / Math.max(r.w / 2, 1)
  const dy = (py - cy) / Math.max(r.h / 2, 1)
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'right' : 'left'
  return dy >= 0 ? 'bottom' : 'top'
}

/**
 * The sides two boxes face each other with: across the wider gap between them, left and right
 * when they stand more apart side by side than one above the other.
 */
export function sidesBetween(a: Rect, b: Rect): [Side, Side] {
  const across = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w))
  const down = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h))
  const [ax, ay] = centre(a)
  const [bx, by] = centre(b)
  if (across >= down) return bx >= ax ? ['right', 'left'] : ['left', 'right']
  return by >= ay ? ['bottom', 'top'] : ['top', 'bottom']
}

/**
 * The side end `which` of a line meets `rect` by itself, with nothing written for it (INS-010):
 * the facing side when the other end is on a box, or the side toward the other end's point.
 */
export function facingSide(
  which: 1 | 2,
  rect: Rect,
  other: { rect?: Rect | undefined; side?: Side | undefined; point: Point },
): Side {
  if (other.rect && other.side) return sideToward(rect, sidePoint(other.rect, other.side))
  if (other.rect)
    return which === 1 ? sidesBetween(rect, other.rect)[0] : sidesBetween(other.rect, rect)[1]
  return sideToward(rect, other.point)
}

export interface ConnectedEnds {
  x1: number
  y1: number
  x2: number
  y2: number
  /** The side each connected end meets, when it is connected. */
  fromSide?: Side
  toSide?: Side
}

/**
 * The ends of a line whose `from` or `to` is a box: each connected end at the middle of its side,
 * each other end where it is written.
 */
export function connectedEnds(
  line: {
    x1: number
    y1: number
    x2: number
    y2: number
    from?: LineTarget | undefined
    to?: LineTarget | undefined
  },
  from: Rect | undefined,
  to: Rect | undefined,
): ConnectedEnds {
  let fromSide = from ? line.from?.side : undefined
  let toSide = to ? line.to?.side : undefined
  if (from && to) {
    const [a, b] = sidesBetween(from, to)
    if (!fromSide && !toSide) [fromSide, toSide] = [a, b]
    else if (!fromSide) fromSide = sideToward(from, sidePoint(to, toSide as Side, line.to?.at))
    else if (!toSide) toSide = sideToward(to, sidePoint(from, fromSide, line.from?.at))
  } else if (from && !fromSide) fromSide = sideToward(from, [line.x2, line.y2])
  else if (to && !toSide) toSide = sideToward(to, [line.x1, line.y1])
  const [x1, y1] = from && fromSide ? sidePoint(from, fromSide, line.from?.at) : [line.x1, line.y1]
  const [x2, y2] = to && toSide ? sidePoint(to, toSide, line.to?.at) : [line.x2, line.y2]
  return {
    x1,
    y1,
    x2,
    y2,
    ...(fromSide ? { fromSide } : {}),
    ...(toSide ? { toSide } : {}),
  }
}

/** Whether a side is left or right, which a line leaves across. */
const across = (side: Side | undefined) => side === 'left' || side === 'right'

/**
 * The points an elbow line goes through (INS-012): out of each box across its side, turning at
 * right angles, once when it leaves one box across and meets the other up or down, twice in the
 * middle between them when it leaves and meets both the same way. An end at a point turns the
 * way the other end does, or across when it goes further across than up or down.
 */
export function elbowPoints(ends: {
  x1: number
  y1: number
  x2: number
  y2: number
  fromSide?: Side | undefined
  toSide?: Side | undefined
}): Point[] {
  const { x1, y1, x2, y2 } = ends
  const wide = Math.abs(x2 - x1) >= Math.abs(y2 - y1)
  const first = ends.fromSide ? across(ends.fromSide) : ends.toSide ? across(ends.toSide) : wide
  const last = ends.toSide ? across(ends.toSide) : first
  if (x1 === x2 || y1 === y2)
    return [
      [x1, y1],
      [x2, y2],
    ]
  if (first && last) {
    const middle = (x1 + x2) / 2
    return [
      [x1, y1],
      [middle, y1],
      [middle, y2],
      [x2, y2],
    ]
  }
  if (!first && !last) {
    const middle = (y1 + y2) / 2
    return [
      [x1, y1],
      [x1, middle],
      [x2, middle],
      [x2, y2],
    ]
  }
  return first
    ? [
        [x1, y1],
        [x2, y1],
        [x2, y2],
      ]
    : [
        [x1, y1],
        [x1, y2],
        [x2, y2],
      ]
}

/**
 * The cubic curve a curved line is drawn as (INS-012): from its start to its end, by the plan an
 * elbow line follows, so it leaves and meets each box across its side. Leaving and meeting the same
 * way, it bends through the elbow's two turns; turning once, through the middles of its two legs,
 * as PowerPoint's curved connectors do. Ends in line make it straight.
 */
export function curveControls(
  ends: Parameters<typeof elbowPoints>[0],
): [Point, Point, Point, Point] {
  const path = elbowPoints(ends)
  const start = path[0] as Point
  const end = path[path.length - 1] as Point
  if (path.length === 4) return [start, path[1] as Point, path[2] as Point, end]
  if (path.length === 3) {
    const turn = path[1] as Point
    return [
      start,
      [(start[0] + turn[0]) / 2, (start[1] + turn[1]) / 2],
      [(turn[0] + end[0]) / 2, (turn[1] + end[1]) / 2],
      end,
    ]
  }
  return [start, start, end, end]
}

/** Points along a cubic curve, `steps` legs long, for placing a label along it. */
export function curvePoints(controls: [Point, Point, Point, Point], steps = 32): Point[] {
  const [a, b, c, d] = controls
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps
    const u = 1 - t
    const mix = (k: 0 | 1) =>
      u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k]
    return [mix(0), mix(1)] as Point
  })
}

/** One cubic piece of a smooth line (INS-015): its two controls and where it ends. */
export type CubicPiece = [Point, Point, Point]

/**
 * A smooth line through `points` (INS-015), as cubic pieces from one point to the next: the
 * Catmull-Rom curve through them, each piece's controls a sixth of the way along the line
 * between its neighbours. At an end, the end stands in for the missing neighbour, so the curve
 * leaves and meets its ends toward the next point.
 */
export function smoothPieces(points: readonly Point[]): CubicPiece[] {
  return points.slice(1).map((to, index) => {
    const from = points[index] as Point
    const before = points[index - 1] ?? from
    const after = points[index + 2] ?? to
    return [
      [from[0] + (to[0] - before[0]) / 6, from[1] + (to[1] - before[1]) / 6],
      [to[0] - (after[0] - from[0]) / 6, to[1] - (after[1] - from[1]) / 6],
      to,
    ]
  })
}
