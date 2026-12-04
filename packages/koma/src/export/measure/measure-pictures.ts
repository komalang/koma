import { CHART_TYPES } from '../../core/lang/semantics/charts/chart'
import type { ChartSpec, ValueAxis } from '../../core/lang/semantics/charts/chart-spec'
import { CHART_COLOURS } from '../../render/chart/chart-draw'
import { chartInputOf } from '../../render/chart/chart-inputs'
import { mathFontOf } from '../../render/math/math-dom'
import { MATH_PARTS, mathLookOf } from '../../render/math/math-engine'
import { itemEntranceOf } from '../measure-motion'
import { picturesOf, texOf } from '../paragraphs'
import { alphaOf, insideLine, type Place } from './measure-place'
import type { ChartContent, Picture, PictureContent } from './measure-types'

/**
 * A diagram as it describes itself: the title and description its writer gave it, which
 * Mermaid puts in the drawing's <title> and <desc>; "Diagram" when it gives none (DGM-006).
 */
function descriptionOf(drawing: SVGElement): string {
  const said = ['title', 'desc']
    .map((tag) => drawing.querySelector(`:scope > ${tag}`)?.textContent?.trim())
    .filter(Boolean)
  return said.length > 0 ? said.join(': ') : 'Diagram'
}

/** Narrows a cropped PDF page's drawing to the part its frame shows (LANG-004, 7m). */
function cropView(drawing: SVGSVGElement, frame: HTMLElement) {
  const share = (name: string) => Number(frame.style.getPropertyValue(name)) || 0
  const box = drawing.viewBox.baseVal
  if (!box?.width || !box.height) return
  const [top, right, bottom, left] = [
    '--crop-top',
    '--crop-right',
    '--crop-bottom',
    '--crop-left',
  ].map(share) as [number, number, number, number]
  const view = [
    box.x + left * box.width,
    box.y + top * box.height,
    box.width * (1 - left - right),
    box.height * (1 - top - bottom),
  ]
  drawing.setAttribute('viewBox', view.join(' '))
  for (const name of ['left', 'top', 'width', 'height', 'position'])
    drawing.style.removeProperty(name)
  drawing.removeAttribute('width')
  drawing.removeAttribute('height')
}

/**
 * Where each picture is drawn, in the slide's logical pixels: the box around
 * a formula's marks or a diagram's drawing, turned with its frame about the
 * frame's centre.
 */
export function drawnPictures(element: HTMLElement, frame: Place) {
  // A chart whose drawing does not carry what the page writes is no picture (CHT-004).
  // Only a chart the page wrote, by a key only it knows, is one (CHT-004).
  const parts = picturesOf(element).filter(
    (part) =>
      !part.classList.contains('koma-chart') ||
      (chartInputOf(part.dataset.chartKey) !== undefined && carriedChart(part) !== undefined),
  )
  if (parts.length === 0) return []
  const origin = element.getBoundingClientRect()
  const measured = parts.map((part) => {
    const diagram = part.querySelector('svg')
    const alpha = part.classList.contains('pdf-figure') && diagram ? alphaOf(diagram) : {}
    // A cropped PDF figure is the part its frame shows, at the frame's place (LANG-004, 7m).
    const cropFrame = part.parentElement?.matches('.koma-crop') ? part.parentElement : null
    let svg = diagram?.outerHTML ?? ''
    if (diagram && (alpha.opacity !== undefined || cropFrame)) {
      const copy = diagram.cloneNode(true) as SVGSVGElement
      copy.style.removeProperty('opacity')
      if (cropFrame) cropView(copy, cropFrame)
      if (copy.style.length === 0) copy.removeAttribute('style')
      svg = copy.outerHTML
    }
    // A PDF figure is described by the alt its writer gave it, never by its file (EXP-002).
    const written = part.classList.contains('pdf-figure') ? part.dataset.alt : undefined
    const chart = part.classList.contains('koma-chart') ? chartContent(part) : undefined
    const what: PictureContent = chart
      ? chart
      : part.classList.contains('diagram') && diagram
        ? { kind: 'diagram', svg, description: written || descriptionOf(diagram) }
        : {
            kind: 'formula',
            tex: texOf(part),
            color: getComputedStyle(marksOf(part)).color,
            // The text the formula was drawn for (RND-003), so PowerPoint's picture matches.
            look: mathLookOf(part.querySelector<HTMLElement>('[data-math-look]')?.dataset.mathLook),
            font: mathFontOf(part.querySelector<HTMLElement>('[data-math-font]')?.dataset.mathFont),
          }
    const rect =
      what.kind === 'chart'
        ? part.getBoundingClientRect()
        : what.kind === 'diagram' && diagram
          ? (cropFrame ?? diagram).getBoundingClientRect()
          : formulaRect(marksOf(part))
    const place = {
      x: rect.left - origin.left,
      y: rect.top - origin.top,
      w: rect.width,
      h: rect.height,
    }
    // A formula in an item its frame shows one at a time enters with that item (LANG-045).
    const entrance = itemEntranceOf(part, element)
    // A framed figure's picture is drawn inside its line (LANG-004).
    return {
      ...what,
      ...alpha,
      ...(cropFrame ? insideLine(cropFrame, place) : place),
      ...(entrance ? { entrance } : {}),
    }
  })
  const turn = (frame.r * Math.PI) / 180
  return measured.map((picture): Picture => {
    const dx = picture.x + picture.w / 2 - frame.w / 2
    const dy = picture.y + picture.h / 2 - frame.h / 2
    const cx = frame.x + frame.w / 2 + dx * Math.cos(turn) - dy * Math.sin(turn)
    const cy = frame.y + frame.h / 2 + dx * Math.sin(turn) + dy * Math.cos(turn)
    return { ...picture, x: cx - picture.w / 2, y: cy - picture.h / 2, r: frame.r }
  })
}

/** A colour as six hex digits with `#`, however the page writes it (`color-mix()`, `oklab()`). */
function hexColour(colour: string): string {
  const canvas = document.createElement('canvas')
  canvas.width = 1
  canvas.height = 1
  const context = canvas.getContext('2d')
  if (!context) return '#000000'
  context.fillStyle = '#000000'
  context.fillStyle = colour
  context.fillRect(0, 0, 1, 1)
  const [r = 0, g = 0, b = 0] = context.getImageData(0, 0, 1, 1).data
  return `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`
}

/** Whether `value` is a list of numbers that are finite, or missing where `missing`. */
const numbers = (value: unknown, missing = false) =>
  Array.isArray(value) &&
  value.every((n) => (missing && n === null) || (typeof n === 'number' && Number.isFinite(n)))

/** Whether `value` is an axis as the page draws one. */
const axis = (value: unknown) =>
  value === undefined ||
  (!!value &&
    typeof value === 'object' &&
    numbers([(value as ValueAxis).min, (value as ValueAxis).max, (value as ValueAxis).step]) &&
    numbers((value as ValueAxis).ticks))

/**
 * What a drawn chart carries, when it has the shape the page writes (CHT-003): anything else, as
 * a lookalike written by hand, is no chart to PowerPoint.
 */
function carriedChart(
  part: HTMLElement,
): { spec: ChartSpec; programs?: ChartContent['programs'] } | undefined {
  let carried: unknown
  try {
    carried = JSON.parse(part.dataset.chart ?? '')
  } catch {
    return undefined
  }
  const spec = (carried as { spec?: Partial<ChartSpec> } | null)?.spec
  if (
    !spec ||
    !(CHART_TYPES as readonly unknown[]).includes(spec.type) ||
    !['none', 'top', 'right', 'bottom'].includes(spec.legend as string) ||
    !Array.isArray(spec.series) ||
    !spec.series.every(
      (one) =>
        typeof one?.name === 'string' &&
        Array.isArray(one.points) &&
        one.points.every(
          (point) =>
            Array.isArray(point) &&
            point.length === 2 &&
            numbers([point[0]]) &&
            numbers([point[1]], true),
        ),
    ) ||
    (spec.categories !== undefined &&
      !(Array.isArray(spec.categories) && spec.categories.every((c) => typeof c === 'string'))) ||
    !axis(spec.x) ||
    !axis(spec.y) ||
    typeof spec.written !== 'object' ||
    spec.written === null
  )
    return undefined
  return carried as { spec: ChartSpec; programs?: ChartContent['programs'] }
}

/** A chart as drawn (CHT-004): what it draws and the theme's colours it is drawn in. */
function chartContent(part: HTMLElement): ChartContent | undefined {
  const carried = carriedChart(part)
  if (!carried) return undefined
  const { spec } = carried
  const count = spec.type === 'pie' ? (spec.categories?.length ?? 0) : spec.series.length
  const style = getComputedStyle(part)
  const colours = Array.from({ length: count }, (_, index) => {
    const mark = part.querySelector<SVGElement>(`[data-series="${(index % CHART_COLOURS) + 1}"]`)
    const colour = mark ? getComputedStyle(mark).getPropertyValue('--chart-colour').trim() : ''
    return hexColour(colour || style.color)
  })
  const point = part.querySelector<SVGElement>('.chart-point')
  const pointColour =
    point && !style.getPropertyValue('--koma-accent').trim()
      ? hexColour(getComputedStyle(point).fill)
      : undefined
  const font = style.fontFamily
    .split(',')[0]
    ?.trim()
    .replace(/^["']|["']$/g, '')
  return {
    kind: 'chart',
    spec,
    ...(carried.programs ? { programs: carried.programs } : {}),
    colours,
    ...(pointColour ? { pointColour } : {}),
    textColour: hexColour(style.color),
    fontSize: Number.parseFloat(style.fontSize) || 16,
    ...(font ? { font } : {}),
  }
}

/** A formula's marks, without the space its block takes. */
const marksOf = (math: HTMLElement) => math.querySelector(MATH_PARTS.drawn) ?? math

/**
 * Where a formula's picture is drawn: its SVG's own box, whose view box the PowerPoint picture
 * keeps whole, not the narrower box around its ink. Anything else, the box around what it holds.
 */
const formulaRect = (marks: Element): DOMRect =>
  marks instanceof SVGSVGElement ? marks.getBoundingClientRect() : contentRect(marks)

/** The box around what `element` holds. */
function contentRect(element: Element): DOMRect {
  const range = document.createRange()
  range.selectNodeContents(element)
  return range.getBoundingClientRect()
}
