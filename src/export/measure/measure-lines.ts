import { WHITE } from '../../core/lang/css/role-colours'
import type { HeadSize, Side } from '../../core/lang/semantics/elements/koma-line'
import { SIDES } from '../../core/lang/semantics/elements/koma-line'
import { headExtent, type LineLook, markedPoints } from '../../render/box'
import { curveWithHeadChords, runsOf } from '../../render/diagram/curve'
import { paletteReader } from '../../render/styles/role-colours'
import { hexOf } from '../look'
import { alphaOf, type Place } from './measure-place'
import type { Connector, CurveShape, Head } from './measure-types'

const SIDE_NAMES: readonly string[] = SIDES

function strokeColour(box: HTMLElement, stroke: string): string {
  const page = box.closest<HTMLElement>('.slide')
  const paper = page
    ? paletteReader(page)(getComputedStyle(page).backgroundColor, WHITE)
    : undefined
  return hexOf(stroke, paper) ?? '000000'
}

/** A drawn curve as a PowerPoint freeform, its points on the page as drawn, turned as it is. */
export function curveShapeOf(box: HTMLElement, place: Place): CurveShape | undefined {
  if (!box.classList.contains('curve') || box.dataset.curve === undefined) return undefined
  const hit = box.querySelector<SVGPathElement>(':scope > svg.line-stroke .line-hit')
  const stroke =
    box.querySelector<SVGPathElement>(':scope > svg.line-stroke .line-path') ?? undefined
  const area = box.querySelector<SVGPathElement>(':scope > svg.line-stroke .curve-fill')
  if (!hit || (!stroke && !area)) return undefined
  let look: Partial<LineLook> = {}
  try {
    look = JSON.parse(box.dataset.look ?? '{}')
  } catch {
    // Invalid serialized line look falls back to defaults.
  }
  const style = stroke ? getComputedStyle(stroke) : undefined
  const drawnWidth = Number.parseFloat(style?.strokeWidth ?? '0')
  const noStroke = !style || style.stroke === 'none' || drawnWidth === 0
  const width = drawnWidth || 1
  const dash = (style?.strokeDasharray ?? '')
    .split(/[\s,]+/)
    .map((part) => Number.parseFloat(part))
    .filter((n) => Number.isFinite(n) && n > 0)
  const arrow = noStroke ? 'none' : (look.arrow ?? 'none')
  const heads: [Head, Head] = [
    arrow === 'start' || arrow === 'both' ? (look.heads?.start ?? 'triangle') : 'none',
    arrow === 'end' || arrow === 'both' ? (look.heads?.end ?? 'triangle') : 'none',
  ]
  // Turned about its middle, as the page turns it.
  const turn = (place.r * Math.PI) / 180
  const [cx, cy] = [place.w / 2, place.h / 2]
  const onPage = ([x, y]: readonly [number, number]): [number, number] => {
    const [dx, dy] = [x - cx, y - cy]
    return [
      place.x + cx + dx * Math.cos(turn) - dy * Math.sin(turn),
      place.y + cy + dx * Math.sin(turn) + dy * Math.cos(turn),
    ]
  }
  return {
    runs: curveWithHeadChords(runsOf(hit.getAttribute('d') ?? ''), {
      ...(heads[0] === 'triangle' ? { start: headExtent(look.sizes?.start ?? 'lg', width) } : {}),
      ...(heads[1] === 'triangle' ? { end: headExtent(look.sizes?.end ?? 'lg', width) } : {}),
    }).map((run) => run.map(onPage)),
    heads,
    sizes: [look.sizes?.start ?? 'lg', look.sizes?.end ?? 'lg'],
    color: style && !noStroke ? strokeColour(box, style.stroke) : '000000',
    width,
    ...(dash.length ? { dash } : {}),
    ...alphaOf(box),
    ...(noStroke ? { noStroke: true as const } : {}),
    ...curveFillOf(box, area, onPage),
  }
}

/**
 * A curve's fill as PowerPoint draws it (LANG-031): its rings on the page, its colour, and its
 * alpha, the colour's own times `fill-opacity` times the element's opacity.
 */
function curveFillOf(
  box: HTMLElement,
  area: SVGPathElement | null,
  onPage: (point: readonly [number, number]) => [number, number],
): { fill?: NonNullable<CurveShape['fill']> } {
  if (!area) return {}
  const rings = runsOf(area.getAttribute('d') ?? '').filter((ring) => ring.length > 2)
  if (!rings.length) return {}
  const style = getComputedStyle(area)
  const written = style.fill.trim()
  const channels = /^rgba?\(([^)]*)\)$/u
    .exec(written)?.[1]
    ?.split(/[\s,/]+/u)
    .filter(Boolean)
  const own =
    channels?.[3] === undefined
      ? 1
      : channels[3].endsWith('%')
        ? Number.parseFloat(channels[3]) / 100
        : Number(channels[3])
  const color = channels
    ? hexOf(`rgb(${channels.slice(0, 3).join(', ')})`)
    : strokeColour(box, written)
  const opacity = Number.parseFloat(style.fillOpacity)
  const alpha =
    (Number.isFinite(own) ? own : 1) *
    (Number.isFinite(opacity) ? opacity : 1) *
    (alphaOf(box).opacity ?? 1)
  if (!color || alpha <= 0) return {}
  return {
    fill: {
      rings: rings.map((ring) => ring.map(onPage)),
      color,
      ...(alpha < 1 ? { alpha } : {}),
    },
  }
}

/** A drawn line as a PowerPoint connector, its ends on the page as drawn (INS-010). */
export function connectorOf(box: HTMLElement, place: Place): Connector | undefined {
  const [x1, y1, x2, y2] = (box.dataset.ends ?? '').split(' ').map(Number)
  if ([x1, y1, x2, y2].some((n) => n === undefined || !Number.isFinite(n))) return undefined
  const stroke = box.querySelector<SVGElement>(
    ':scope > svg.line-stroke :is(line, .line-path):not(.line-hit)',
  )
  if (!stroke) return undefined
  const style = getComputedStyle(stroke)
  const width = Number.parseFloat(style.strokeWidth) || 1
  const dash = style.strokeDasharray
    .split(/[\s,]+/)
    .map((part) => Number.parseFloat(part))
    .filter((n) => Number.isFinite(n) && n > 0)
  const heads = (box.dataset.heads ?? 'none none').split(' ') as [Head, Head]
  const sizes = (box.dataset.headSizes ?? 'md md').split(' ') as [HeadSize, HeadSize]
  let targets: {
    from?: { id: string; at?: number }
    to?: { id: string; at?: number }
  } = {}
  try {
    targets = JSON.parse(box.dataset.connect ?? '{}')
  } catch {
    // Invalid serialized connector targets fall back to unattached ends.
  }
  const [fromSide, toSide] = (box.dataset.sides ?? '- -').split(' ')
  // PowerPoint holds an end only at the middle of a side; one met elsewhere on it is drawn where
  // the slide draws it, not held to the box (INS-014).
  const end = (target: { id: string; at?: number } | undefined, side: string | undefined) =>
    target &&
    side &&
    SIDE_NAMES.includes(side) &&
    (target.at === undefined || Math.abs(target.at - 0.5) < 1e-6)
      ? { id: target.id, side: side as Side }
      : undefined
  const from = end(targets.from, fromSide)
  const to = end(targets.to, toSide)
  const unheld = (targets.from && !from ? 1 : 0) + (targets.to && !to ? 1 : 0)
  const points = markedPoints(box)
  return {
    ...(points
      ? {
          points: points.map(([x, y]): [number, number] => [place.x + x, place.y + y]),
          ...(box.dataset.smooth === undefined ? {} : { smooth: true }),
        }
      : {}),
    x1: place.x + (x1 as number),
    y1: place.y + (y1 as number),
    x2: place.x + (x2 as number),
    y2: place.y + (y2 as number),
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
    heads,
    sizes,
    color: strokeColour(box, style.stroke),
    width,
    ...(dash.length ? { dash } : {}),
    ...alphaOf(box),
    ...(box.dataset.route === 'elbow' || box.dataset.route === 'curve'
      ? {
          elbow: [side(fromSide), side(toSide)] as [Side | '-', Side | '-'],
          ...(box.dataset.route === 'curve' ? { curved: true } : {}),
        }
      : {}),
    ...(unheld ? { unheld: unheld as 1 | 2 } : {}),
  }
}

const side = (written: string | undefined): Side | '-' =>
  written && SIDE_NAMES.includes(written) ? (written as Side) : '-'
