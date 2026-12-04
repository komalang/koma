/**
 * Deterministic placement and drag projection for line labels (INS-017, INS-018).
 * Pure geometry in logical page coordinates, shared by DOM rendering, canvas dragging,
 * and PowerPoint export.
 */
import type { LabelSide, Route, Side } from '../lang/semantics/elements/koma-line'
import {
  curveControls,
  curvePoints,
  elbowPoints,
  type Point,
  type Rect,
  smoothPieces,
} from './connect'

export interface LineGeometry {
  x1: number
  y1: number
  x2: number
  y2: number
  fromSide?: Side | undefined
  toSide?: Side | undefined
  route?: Route | undefined
  points?: readonly Point[] | undefined
  smooth?: boolean | undefined
}

export interface LabelCandidate {
  t: number
  side: LabelSide
  rect: Rect
  score: number
}

export interface LineLabelPlacementInput {
  /** Sampled polyline of this line in logical page coordinates. */
  polyline: readonly Point[]
  /** Measured label box size in logical page coordinates. */
  labelSize: { w: number; h: number }
  /** Label font size in logical px (gap = 0.3 * fontSize, INS-017). */
  fontSize: number
  /** Explicit `label-at` (0..1), if authored. */
  labelAt?: number | undefined
  /** Explicit `label-side` (`left`|`right`), if authored. */
  labelSide?: LabelSide | undefined
  /** Logical page dimensions. */
  page: { w: number; h: number }
  /** Page padding inset (for the 50-weight margin penalty). */
  padding?: { top: number; right: number; bottom: number; left: number } | undefined
  /** Rectangles of other page elements (boxes, figures, tables, shapes, connected boxes). */
  obstacles?: readonly Rect[] | undefined
  /** Rectangles of earlier line labels on the same page. */
  earlierLabels?: readonly Rect[] | undefined
  /** Rectangles of arrowheads on this line and other lines. */
  arrowheads?: readonly Rect[] | undefined
  /** Polylines of other lines on the same page (200-weight crossing penalty). */
  otherLines?: readonly (readonly Point[])[] | undefined
}

/** Build a sampled polyline in page coordinates for any Koma line shape (INS-017). */
export function linePolyline(line: LineGeometry): Point[] {
  if (line.points && line.points.length >= 2) {
    if (!line.smooth) return [...line.points]
    const pieces = smoothPieces(line.points)
    const out: Point[] = []
    for (let i = 0; i < pieces.length; i++) {
      const start = line.points[i] as Point
      const [c1, c2, end] = pieces[i] as [Point, Point, Point]
      const sampled = curvePoints([start, c1, c2, end], 16)
      if (i > 0) sampled.shift()
      out.push(...sampled)
    }
    return out
  }
  if (line.route === 'elbow') return elbowPoints(line)
  if (line.route === 'curve') return curvePoints(curveControls(line), 32)
  return [
    [line.x1, line.y1],
    [line.x2, line.y2],
  ]
}

/** Cumulative arc lengths along a polyline. */
function arcLengths(poly: readonly Point[]): number[] {
  const lengths = [0]
  let total = 0
  for (let i = 1; i < poly.length; i++) {
    const a = poly[i - 1] as Point
    const b = poly[i] as Point
    total += Math.hypot(b[0] - a[0], b[1] - a[1])
    lengths.push(total)
  }
  return lengths
}

/**
 * Sample a point and unit tangent at arc-length fraction `t` (0..1) along `poly` (INS-017).
 * When `t` lands exactly on an interior corner of a polyline, uses the direction of the
 * segment after the corner.
 */
export function pointAlongPolyline(
  poly: readonly Point[],
  t: number,
): { point: Point; tangent: Point; segmentIndex: number } {
  if (poly.length === 0) return { point: [0, 0], tangent: [1, 0], segmentIndex: 0 }
  if (poly.length === 1) return { point: poly[0] as Point, tangent: [1, 0], segmentIndex: 0 }
  const lengths = arcLengths(poly)
  const total = lengths[lengths.length - 1] ?? 0
  if (total <= 1e-9) return { point: poly[0] as Point, tangent: [1, 0], segmentIndex: 0 }
  const clamped = Math.max(0, Math.min(1, t))
  const target = clamped * total
  const lastSeg = poly.length - 2
  let seg = lastSeg
  for (let i = 0; i <= lastSeg; i++) {
    const endDist = lengths[i + 1] ?? total
    // Strict `<` on interior corners picks the segment after the corner (INS-017).
    if (i < lastSeg ? target < endDist - 1e-9 : target <= endDist + 1e-9) {
      seg = i
      break
    }
  }
  const a = poly[seg] as Point
  const b = poly[seg + 1] as Point
  const segStart = lengths[seg] ?? 0
  const segLen = (lengths[seg + 1] ?? total) - segStart
  if (segLen <= 1e-9) {
    // Fall back to nearest non-degenerate segment direction.
    for (let j = seg + 1; j <= lastSeg; j++) {
      const p1 = poly[j] as Point
      const p2 = poly[j + 1] as Point
      const d = Math.hypot(p2[0] - p1[0], p2[1] - p1[1])
      if (d > 1e-9)
        return { point: a, tangent: [(p2[0] - p1[0]) / d, (p2[1] - p1[1]) / d], segmentIndex: j }
    }
    return { point: a, tangent: [1, 0], segmentIndex: seg }
  }
  const u = Math.max(0, Math.min(1, (target - segStart) / segLen))
  return {
    point: [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u],
    tangent: [(b[0] - a[0]) / segLen, (b[1] - a[1]) / segLen],
    segmentIndex: seg,
  }
}

/** Unit normal in screen coordinates (+x right, +y down) for `left` or `right` of `tangent`. */
function normalForSide([tx, ty]: Point, side: LabelSide): Point {
  return side === 'left' ? [ty, -tx] : [-ty, tx]
}

/** Preferred side for a segment tangent (INS-017): top when horizontal-ish, right when vertical-ish. */
export function preferredSideForTangent(tangent: Point): LabelSide {
  const [tx, ty] = tangent
  const left = normalForSide(tangent, 'left')
  const right = normalForSide(tangent, 'right')
  if (Math.abs(tx) >= Math.abs(ty)) {
    // Prefer top (smaller y normal).
    return left[1] <= right[1] ? 'left' : 'right'
  }
  // Prefer right (larger x normal).
  return left[0] >= right[0] ? 'left' : 'right'
}

/** Intersection area of two axis-aligned rectangles. */
function overlapArea(a: Rect, b: Rect): number {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)
  return w > 0 && h > 0 ? w * h : 0
}

/** Whether segment [a, b] intersects axis-aligned rectangle `r` (Liang-Barsky). */
function segmentIntersectsRect(a: Point, b: Point, r: Rect): boolean {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  let t0 = 0
  let t1 = 1
  const checks: [number, number][] = [
    [-dx, a[0] - r.x],
    [dx, r.x + r.w - a[0]],
    [-dy, a[1] - r.y],
    [dy, r.y + r.h - a[1]],
  ]
  for (const [p, q] of checks) {
    if (Math.abs(p) <= 1e-12) {
      if (q < 0) return false
    } else {
      const ratio = q / p
      if (p < 0) {
        if (ratio > t1) return false
        if (ratio > t0) t0 = ratio
      } else {
        if (ratio < t0) return false
        if (ratio < t1) t1 = ratio
      }
    }
  }
  return t0 <= t1
}

/** Build the candidate rectangle at `(t, side)` along `poly` (INS-017). */
export function labelRectAt(
  poly: readonly Point[],
  t: number,
  side: LabelSide,
  size: { w: number; h: number },
  fontSize: number,
): { rect: Rect; tangent: Point; segmentIndex: number } {
  const { point, tangent, segmentIndex } = pointAlongPolyline(poly, t)
  const [nx, ny] = normalForSide(tangent, side)
  const gap = 0.3 * fontSize
  const offset = gap + Math.abs((size.w / 2) * nx) + Math.abs((size.h / 2) * ny)
  const cx = point[0] + nx * offset
  const cy = point[1] + ny * offset
  return {
    rect: { x: cx - size.w / 2, y: cy - size.h / 2, w: size.w, h: size.h },
    tangent,
    segmentIndex,
  }
}

/**
 * Choose the best placement for a line label (INS-017, INS-018).
 * Returns the chosen candidate and the full scored candidate list in tie-break order.
 */
export function placeLineLabel(input: LineLabelPlacementInput): {
  chosen: LabelCandidate
  candidates: LabelCandidate[]
} {
  const { polyline, labelSize, fontSize, labelAt, labelSide, page } = input
  const labelArea = Math.max(labelSize.w * labelSize.h, 1)
  const pageRect: Rect = { x: 0, y: 0, w: page.w, h: page.h }
  const pad = input.padding
  const contentRect: Rect | undefined = pad
    ? {
        x: pad.left,
        y: pad.top,
        w: Math.max(0, page.w - pad.left - pad.right),
        h: Math.max(0, page.h - pad.top - pad.bottom),
      }
    : undefined

  // Explicit both `label-at` and `label-side`: place directly without moving (INS-018).
  if (labelAt !== undefined && labelSide !== undefined) {
    const { rect } = labelRectAt(polyline, labelAt, labelSide, labelSize, fontSize)
    const chosen: LabelCandidate = { t: labelAt, side: labelSide, rect, score: 0 }
    return { chosen, candidates: [chosen] }
  }

  const fractions = labelAt !== undefined ? [labelAt] : [0.5, 1 / 3, 2 / 3]
  const candidates: LabelCandidate[] = []

  for (const t of fractions) {
    const { tangent } = pointAlongPolyline(polyline, t)
    const preferred = preferredSideForTangent(tangent)
    const sides: LabelSide[] =
      labelSide !== undefined ? [labelSide] : [preferred, preferred === 'left' ? 'right' : 'left']
    for (const side of sides) {
      const { rect, segmentIndex } = labelRectAt(polyline, t, side, labelSize, fontSize)
      let score = 0
      for (const obstacle of input.obstacles ?? []) {
        score += (overlapArea(rect, obstacle) / labelArea) * 1000
      }
      for (const earlier of input.earlierLabels ?? []) {
        score += (overlapArea(rect, earlier) / labelArea) * 1000
      }
      for (const head of input.arrowheads ?? []) {
        score += (overlapArea(rect, head) / labelArea) * 1000
      }
      const inside = overlapArea(rect, pageRect)
      const outside = Math.max(0, labelArea - inside)
      score += (outside / labelArea) * 1000
      if (contentRect) {
        const insideContent = overlapArea(rect, contentRect)
        const marginOverlap = Math.max(0, inside - insideContent)
        score += (marginOverlap / labelArea) * 50
      }
      for (const other of input.otherLines ?? []) {
        for (let i = 0; i < other.length - 1; i++) {
          if (segmentIntersectsRect(other[i] as Point, other[i + 1] as Point, rect)) {
            score += 200
            break
          }
        }
      }
      // Crossing other segments of this same line (excluding the anchored segment).
      for (let i = 0; i < polyline.length - 1; i++) {
        if (i === segmentIndex) continue
        if (segmentIntersectsRect(polyline[i] as Point, polyline[i + 1] as Point, rect)) {
          score += 200
        }
      }
      if (Math.abs(t - 0.5) > 1e-6) score += 5
      if (side !== preferred) score += 2
      candidates.push({ t, side, rect, score })
    }
  }

  let best = candidates[0] as LabelCandidate
  for (let i = 1; i < candidates.length; i++) {
    const candidate = candidates[i] as LabelCandidate
    if (candidate.score < best.score - 1e-9) best = candidate
  }
  return { chosen: best, candidates }
}

const SNAP_FRACTIONS = [1 / 3, 0.5, 2 / 3] as const

/**
 * Project a pointer onto the closest point of `poly`, determining `t` (0..1) and `side`
 * (`left`|`right`) for canvas label dragging (INS-018). Optionally snaps `t` to 1/3, 1/2, or 2/3
 * when within `snapDistance` logical px.
 */
export function projectPointerOnPolyline(
  poly: readonly Point[],
  pointer: Point,
  snapDistance = 0,
): { t: number; side: LabelSide; snapped: boolean } {
  if (poly.length < 2) return { t: 0.5, side: 'left', snapped: false }
  const lengths = arcLengths(poly)
  const total = lengths[lengths.length - 1] ?? 0
  if (total <= 1e-9) return { t: 0.5, side: 'left', snapped: false }

  let bestDistSq = Number.POSITIVE_INFINITY
  let bestT = 0.5
  let bestSide: LabelSide = 'left'

  for (let i = 0; i < poly.length - 1; i++) {
    const a = poly[i] as Point
    const b = poly[i + 1] as Point
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const lenSq = dx * dx + dy * dy
    if (lenSq <= 1e-12) continue
    const u = Math.max(
      0,
      Math.min(1, ((pointer[0] - a[0]) * dx + (pointer[1] - a[1]) * dy) / lenSq),
    )
    const px = a[0] + u * dx
    const py = a[1] + u * dy
    const distSq = (pointer[0] - px) ** 2 + (pointer[1] - py) ** 2
    if (distSq < bestDistSq) {
      bestDistSq = distSq
      const segStart = lengths[i] ?? 0
      const segLen = Math.sqrt(lenSq)
      bestT = (segStart + u * segLen) / total
      const tx = dx / segLen
      const ty = dy / segLen
      // Dot with left normal (ty, -tx): >= 0 means left side.
      const dotLeft = ty * (pointer[0] - px) - tx * (pointer[1] - py)
      bestSide = dotLeft >= 0 ? 'left' : 'right'
    }
  }

  let snapped = false
  if (snapDistance > 0) {
    let closestSnapDist = snapDistance
    for (const frac of SNAP_FRACTIONS) {
      const { point } = pointAlongPolyline(poly, frac)
      const dist = Math.hypot(pointer[0] - point[0], pointer[1] - point[1])
      if (dist <= closestSnapDist) {
        closestSnapDist = dist
        bestT = frac
        snapped = true
      }
    }
  }

  return { t: Math.max(0, Math.min(1, bestT)), side: bestSide, snapped }
}
