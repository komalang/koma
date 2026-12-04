/**
 * Lines connected to boxes, placed where the boxes are drawn (INS-010). The model places a line
 * whose boxes have a whole place of their own; a box in a flow, or one whose height its text
 * gives, is only known once it is drawn, so every drawn page places its connected lines again
 * after it is laid out, as it fits its text (LYT-017).
 */
import type {
  LabelSide,
  LineTarget,
  Route,
  Side,
} from '../../core/lang/semantics/elements/koma-line'
import { lineLayout } from '../../core/lang/semantics/elements/koma-line'
import { connectedEnds, type Point, type Rect } from '../../core/model/connect'
import { linePolyline, placeLineLabel } from '../../core/model/line-label-place'
import { type LineLook, lineSvg, markedPoints } from '../box'

type Placed = LineLook & {
  x1: number
  y1: number
  x2: number
  y2: number
  from?: LineTarget
  to?: LineTarget
}

const round = (value: number) => Math.round(value * 10) / 10

/** The width a line is drawn with, as its page styles it, or undefined before it is styled. */
function drawnWidth(element: HTMLElement): number | undefined {
  const stroke = element.querySelector<SVGElement>(
    ':scope > svg.line-stroke :is(line, .line-path):not(.line-hit)',
  )
  const width = stroke ? Number.parseFloat(getComputedStyle(stroke).strokeWidth) : Number.NaN
  return Number.isFinite(width) && width > 0 ? width : undefined
}

/**
 * Draws again the heads of each line under `root` that is not connected, at the size the width
 * it is drawn with gives them (INS-011): its theme, its classes and its `style` give that width,
 * which only the page knows.
 */
export function sizeLineHeads(root: ParentNode) {
  for (const element of root.querySelectorAll<HTMLElement>('.slide .line[data-look]')) {
    const svg = element.querySelector<SVGSVGElement>(':scope > svg.line-stroke')
    const width = drawnWidth(element)
    if (!svg || width === undefined || Number(svg.dataset.width) === round(width)) continue
    let look: LineLook
    try {
      look = JSON.parse(element.dataset.look ?? '') as LineLook
    } catch {
      continue
    }
    const [x1, y1, x2, y2] = (element.dataset.ends ?? '').split(' ').map(Number)
    if ([x1, y1, x2, y2].some((n) => n === undefined || !Number.isFinite(n))) continue
    const [fromSide, toSide] = (element.dataset.sides ?? '- -').split(' ')
    const side = (written: string | undefined) =>
      written && written !== '-' ? (written as Side) : undefined
    svg.outerHTML = lineSvg(
      {
        x1: x1 as number,
        y1: y1 as number,
        x2: x2 as number,
        y2: y2 as number,
        fromSide: side(fromSide),
        toSide: side(toSide),
        points: markedPoints(element),
      },
      { ...look, width },
      Number(svg.getAttribute('width')) || 0,
      Number(svg.getAttribute('height')) || 0,
    )
  }
}

/** Find the connectors that depend on any of these drawn boxes, once per drag (INS-010). */
export function followDraggedBoxes(moving: readonly HTMLElement[]) {
  const directlyMoved = new Set(moving.filter((element) => element.dataset.connect !== undefined))
  const keys = new Map<Element, Set<string>>()
  for (const box of moving) {
    const slide = box.closest('.slide')
    if (!slide) continue
    let ids = keys.get(slide)
    if (!ids) {
      ids = new Set()
      keys.set(slide, ids)
    }
    for (const target of [box, ...box.querySelectorAll<HTMLElement>('[data-koma-id]')]) {
      if (target.dataset.komaId) ids.add(target.dataset.komaId)
    }
  }
  const affected = [...keys].flatMap(([slide, ids]) =>
    [...slide.querySelectorAll<HTMLElement>('.koma.line[data-connect]')].filter((element) => {
      if (directlyMoved.has(element)) return true
      const ends = ids.size ? readConnector(element) : undefined
      return !!(ends && ((ends.from && ids.has(ends.from.id)) || (ends.to && ids.has(ends.to.id))))
    }),
  )
  const affectedSlides = new Set(
    affected.map((el) => el.closest('.slide')).filter((s): s is Element => !!s),
  )
  return (offset?: Pick<Rect, 'x' | 'y'>) => {
    for (const element of affected)
      if (element.isConnected)
        placeConnector(element, directlyMoved.has(element) ? offset : undefined)
    for (const slide of affectedSlides) if (slide.isConnected) placeLineLabels(slide)
  }
}

function readConnector(element: HTMLElement): Placed | undefined {
  try {
    return JSON.parse(element.dataset.connect ?? '') as Placed
  } catch {
    return undefined
  }
}

/** Places each connected line under `root` at the boxes it connects, as they are drawn. */
export function placeConnectors(root: ParentNode) {
  for (const element of root.querySelectorAll<HTMLElement>('.slide .koma.line[data-connect]'))
    placeConnector(element)
}

function placeConnector(element: HTMLElement, offset?: Pick<Rect, 'x' | 'y'>) {
  const holder = element.offsetParent
  const section = element.closest('.slide')
  if (!(holder instanceof HTMLElement) || !section || holder.offsetWidth === 0) return
  const placed = readConnector(element)
  if (!placed) return
  // A connector selected with a box moves only its free ends. The attached ends
  // come from the translated boxes, so the line itself must not be translated again.
  if (offset && !placed.from) {
    placed.x1 += offset.x
    placed.y1 += offset.y
  }
  if (offset && !placed.to) {
    placed.x2 += offset.x
    placed.y2 += offset.y
  }
  const origin = holder.getBoundingClientRect()
  // The page may be drawn smaller or larger than its logical size, as the canvas zooms.
  const scale = origin.width / holder.offsetWidth || 1
  const rectOf = (target: LineTarget | undefined): Rect | undefined => {
    if (!target) return undefined
    const box = [
      ...section.querySelectorAll<HTMLElement>(`[data-koma-id="${CSS.escape(target.id)}"]`),
    ].find((candidate) => candidate !== element && !candidate.contains(element))
    if (!box) return undefined
    const r = box.getBoundingClientRect()
    // A shape's end stops on its outline, as drawn (LANG-041).
    const corner = Number.parseFloat(getComputedStyle(box).borderTopLeftRadius) || 0
    const outline: Rect['outline'] = box.classList.contains('shape-ellipse')
      ? { kind: 'ellipse' }
      : box.classList.contains('shape-rect') && corner > 0
        ? { kind: 'rect', radius: corner }
        : undefined
    return {
      x: (r.left - origin.left) / scale - holder.clientLeft,
      y: (r.top - origin.top) / scale - holder.clientTop,
      w: r.width / scale,
      h: r.height / scale,
      ...(outline ? { outline } : {}),
    }
  }
  const from = rectOf(placed.from)
  const to = rectOf(placed.to)
  // A box not drawn on this page leaves the line undrawn, as its finding says (INS-010).
  const lost = (placed.from && !from) || (placed.to && !to)
  element.style.visibility = lost ? 'hidden' : ''
  if (lost) return
  const ends = connectedEnds(placed, from, to)
  const { x, y, w, h } = lineLayout(ends)
  const relative = {
    x1: ends.x1 - x,
    y1: ends.y1 - y,
    x2: ends.x2 - x,
    y2: ends.y2 - y,
    fromSide: ends.fromSide,
    toSide: ends.toSide,
  }
  const marked = [relative.x1, relative.y1, relative.x2, relative.y2].map(round).join(' ')
  // Its heads follow the width it is drawn with (INS-011).
  const width = drawnWidth(element)
  if (width !== undefined) placed.width = width
  const svg = element.querySelector<SVGSVGElement>(':scope > svg.line-stroke')
  const sized =
    !svg ||
    svg.dataset.width === undefined ||
    Number(svg.dataset.width) === round(placed.width ?? 3)
  const place = { left: x, top: y, width: w, height: h }
  const moved = Object.entries(place).some(
    ([key, value]) => element.style.getPropertyValue(key) !== `${round(value)}px`,
  )
  if (!moved && element.dataset.ends === marked && sized) return
  for (const [key, value] of Object.entries(place))
    element.style.setProperty(key, `${round(value)}px`, 'important')
  element.dataset.ends = marked
  element.dataset.sides = `${ends.fromSide ?? '-'} ${ends.toSide ?? '-'}`
  if (svg) svg.outerHTML = lineSvg(relative, placed, w, h)
}

/**
 * Compute a drawn `.koma.line` element's polyline in logical page coordinates relative to
 * its `.slide` section (INS-017, INS-018).
 */
export function drawnLinePolyline(
  element: HTMLElement,
  sectionRect: DOMRect,
  scale: number,
): { polyline: Point[]; originX: number; originY: number } | undefined {
  const elRect = element.getBoundingClientRect()
  const originX = (elRect.left - sectionRect.left) / scale
  const originY = (elRect.top - sectionRect.top) / scale
  const pts = markedPoints(element)
  if (pts && pts.length >= 2) {
    const smooth = element.dataset.smooth !== undefined
    const pagePts = pts.map(([px, py]): Point => [originX + px, originY + py])
    return {
      polyline: linePolyline({
        x1: pagePts[0]?.[0] ?? 0,
        y1: pagePts[0]?.[1] ?? 0,
        x2: pagePts.at(-1)?.[0] ?? 0,
        y2: pagePts.at(-1)?.[1] ?? 0,
        points: pagePts,
        smooth,
      }),
      originX,
      originY,
    }
  }
  const [x1, y1, x2, y2] = (element.dataset.ends ?? '').split(' ').map(Number)
  if ([x1, y1, x2, y2].some((n) => n === undefined || !Number.isFinite(n))) return undefined
  const [fromSideRaw, toSideRaw] = (element.dataset.sides ?? '- -').split(' ')
  const side = (s: string | undefined) => (s && s !== '-' ? (s as Side) : undefined)
  const route = element.dataset.route as Route | undefined
  return {
    polyline: linePolyline({
      x1: originX + (x1 as number),
      y1: originY + (y1 as number),
      x2: originX + (x2 as number),
      y2: originY + (y2 as number),
      fromSide: side(fromSideRaw),
      toSide: side(toSideRaw),
      route,
    }),
    originX,
    originY,
  }
}

/**
 * Places every line label under `root` in source order using the INS-017/INS-018 candidate
 * scoring model. Runs after `placeConnectors` so connected lines and their labels track boxes.
 */
export function placeLineLabels(root: ParentNode) {
  const slides =
    root instanceof Element && root.classList.contains('slide')
      ? [root]
      : [...root.querySelectorAll('.slide')]
  for (const section of slides) {
    if (!(section instanceof HTMLElement) || section.offsetWidth === 0) continue
    const lines = [...section.querySelectorAll<HTMLElement>('.koma.line')]
    if (!lines.some((el) => el.querySelector(':scope > .line-label'))) continue

    const sectionRect = section.getBoundingClientRect()
    const scale = sectionRect.width / section.offsetWidth || 1
    const page = { w: section.offsetWidth, h: section.offsetHeight }
    const cs = getComputedStyle(section)
    const padding = {
      top: Number.parseFloat(cs.paddingTop) || 0,
      right: Number.parseFloat(cs.paddingRight) || 0,
      bottom: Number.parseFloat(cs.paddingBottom) || 0,
      left: Number.parseFloat(cs.paddingLeft) || 0,
    }

    const toPageRect = (r: DOMRect): Rect => ({
      x: (r.left - sectionRect.left) / scale,
      y: (r.top - sectionRect.top) / scale,
      w: r.width / scale,
      h: r.height / scale,
    })

    // Collect obstacles: all visible non-line .koma elements that are not mere layout wrappers.
    const obstacles: Rect[] = []
    for (const el of section.querySelectorAll<HTMLElement>('.koma:not(.line)')) {
      if (el.style.visibility === 'hidden') continue
      if (el.classList.contains('koma-page-flow')) continue
      // Skip split/row/col wrappers that contain child .koma elements (their children are obstacles).
      if (el.querySelector(':scope > .koma, :scope > .koma-content > .koma')) continue
      const r = toPageRect(el.getBoundingClientRect())
      if (r.w > 0 && r.h > 0) obstacles.push(r)
    }

    // Collect polylines and arrowhead rects for all lines on the slide.
    const lineInfos = lines.map((el) => {
      const hidden = el.style.visibility === 'hidden'
      const geom = hidden ? undefined : drawnLinePolyline(el, sectionRect, scale)
      const heads: Rect[] = []
      if (!hidden) {
        for (const headEl of el.querySelectorAll<SVGElement>(
          ':scope > svg.line-stroke .line-head',
        )) {
          const r = toPageRect(headEl.getBoundingClientRect())
          if (r.w > 0 && r.h > 0) heads.push(r)
        }
      }
      return { el, geom, heads }
    })

    const allHeads = lineInfos.flatMap((info) => info.heads)
    const earlierLabels: Rect[] = []

    for (let i = 0; i < lineInfos.length; i++) {
      const info = lineInfos[i]
      if (!info?.geom) continue
      const labelEl = info.el.querySelector<HTMLElement>(':scope > .line-label')
      if (!labelEl) continue
      const labelW = labelEl.offsetWidth || labelEl.getBoundingClientRect().width / scale
      const labelH = labelEl.offsetHeight || labelEl.getBoundingClientRect().height / scale
      const fontSize = Number.parseFloat(getComputedStyle(labelEl).fontSize) || 18

      const rawAt = info.el.dataset.labelAt
      const parsedAt = rawAt !== undefined ? Number(rawAt) : Number.NaN
      const labelAt = Number.isFinite(parsedAt) ? parsedAt / 100 : undefined
      const rawSide = info.el.dataset.labelSide
      const labelSide: LabelSide | undefined =
        rawSide === 'left' || rawSide === 'right' ? rawSide : undefined

      const otherLines = lineInfos
        .filter((other, idx) => idx !== i && other.geom !== undefined)
        .map((other) => other.geom?.polyline as Point[])

      const { chosen } = placeLineLabel({
        polyline: info.geom.polyline,
        labelSize: { w: labelW, h: labelH },
        fontSize,
        labelAt,
        labelSide,
        page,
        padding,
        obstacles,
        earlierLabels,
        arrowheads: allHeads,
        otherLines,
      })

      labelEl.style.left = `${round(chosen.rect.x - info.geom.originX)}px`
      labelEl.style.top = `${round(chosen.rect.y - info.geom.originY)}px`
      labelEl.dataset.placedAt = String(Math.round(chosen.t * 100))
      labelEl.dataset.placedSide = chosen.side
      earlierLabels.push(chosen.rect)
    }
  }
}
