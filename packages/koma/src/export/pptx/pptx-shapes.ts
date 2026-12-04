import type PptxGenJS from 'pptxgenjs'
import type { BoxShadow } from '../look'
import type { MeasuredSlide } from '../measure'
import { pxToInches, pxToPoints } from '../units'

/**
 * The strips the lines along a page's edges are written as (PAGE-008), in inches: each as thick
 * as its line, inside the page along that edge, as the page draws it.
 */
export function pageEdgeStrips(
  page: { width: number; height: number },
  edges: readonly NonNullable<MeasuredSlide['edges']>[number][],
) {
  const frame = { x: 0, y: 0, w: page.width, h: page.height, r: 0 }
  return edges.map((edge) => ({
    place: sideStrip(
      frame,
      edge.side,
      Math.min(
        edge.width,
        edge.side === 'top' || edge.side === 'bottom' ? page.height : page.width,
      ),
    ),
    color: edge.color,
  }))
}

/**
 * The strip a line on one side of a frame is drawn as, in inches: as thick as the line, along the
 * inside of that edge, and turned with the frame about the frame's centre.
 */
export function sideStrip(
  frame: { x: number; y: number; w: number; h: number; r: number },
  side: 'top' | 'right' | 'bottom' | 'left',
  width: number,
) {
  const across = side === 'top' || side === 'bottom'
  const w = across ? frame.w : width
  const h = across ? width : frame.h
  const x = side === 'right' ? frame.x + frame.w - width : frame.x
  const y = side === 'bottom' ? frame.y + frame.h - width : frame.y
  // The strip's centre, turned about the frame's.
  const turn = (frame.r * Math.PI) / 180
  const [cx, cy] = [frame.x + frame.w / 2, frame.y + frame.h / 2]
  const [dx, dy] = [x + w / 2 - cx, y + h / 2 - cy]
  const mx = cx + dx * Math.cos(turn) - dy * Math.sin(turn)
  const my = cy + dx * Math.sin(turn) + dy * Math.cos(turn)
  return {
    x: pxToInches(mx - w / 2),
    y: pxToInches(my - h / 2),
    w: pxToInches(w),
    h: pxToInches(h),
    rotate: frame.r,
  }
}

/**
 * A corner radius as the library takes it, in inches, at most half the shorter side, as the slide
 * draws a radius too large for its box. The library reads none for 0.
 */
export const cornerRadius = (radius: number, w: number, h: number) =>
  pxToInches(Math.min(radius, Math.min(w, h) / 2))

/**
 * A box's drop shadow as the library writes one: its blur and distance in points, its angle in
 * whole degrees up to 359. The library takes an angle of 0 as unset, so a shadow falling
 * straight right is written a degree short of it, within the rounding it already does.
 */
export function shadowOf(shadow: BoxShadow): PptxGenJS.ShadowProps {
  return {
    type: 'outer',
    color: shadow.color,
    opacity: shadow.opacity,
    blur: pxToPoints(shadow.blur),
    offset: pxToPoints(shadow.offset),
    angle: Math.round(shadow.angle) % 360 || 359,
  }
}
