import type PptxGenJS from 'pptxgenjs'
import type { PageSize } from '../../core/model/page'
import type { MathRenderer } from '../../render/math/math-engine'
import type { Frame, MeasuredSlide } from '../measure'
import type { EntranceTiming } from '../measure-motion'
import type { Paragraph } from '../paragraphs'
import type { ExportProgress } from '../progress'
import { pxToInches, pxToPoints } from '../units'
import { addChart } from './pptx-chart'
import {
  curvePlaceholderName,
  holderName,
  placeholderName,
  type SlideConnectors,
} from './pptx-connectors'
import { type OfficePlatform, officePlatform } from './pptx-fonts'
import { hasMotion, motionName, paragraphMotionName, type SlideMotion } from './pptx-motion'
import { oneSettingsEach } from './pptx-package'
import { imageFile, pictureImage } from './pptx-pictures'
import { cornerRadius, pageEdgeStrips, shadowOf, sideStrip } from './pptx-shapes'
import { addTable } from './pptx-table'
import { paragraphCount, textRuns } from './pptx-text'

export { pageEdgeStrips } from './pptx-shapes'
export { bulletCode } from './pptx-text'

/**
 * The deck as a PowerPoint file (EXP-002, ADR-0010): each slide at the
 * deck's page size, each slot, box and value an editable text box at its
 * place and size (LYT-009), the page number PowerPoint's slide number, its headings, emphasis, code and lists as PowerPoint
 * formatting, each display formula and diagram an SVG picture with formula
 * source or a human-readable diagram description as alt text, each picture file at its drawn place, behind the
 * text (AST-007), and the speaker notes as the slide's notes. Each face is named as the
 * computer that writes the file has it (`pptx-fonts.ts`). The library is loaded only when
 * exporting.
 */
export async function buildPptx(
  slides: MeasuredSlide[],
  page: PageSize,
  title = '',
  mathRenderer?: MathRenderer,
  progress?: ExportProgress,
  platform: OfficePlatform = officePlatform(),
): Promise<Blob> {
  // Loading the library is part of writing the first page.
  if (slides.length) await progress?.({ phase: 'write', page: 1, total: slides.length })
  const { default: PptxGenJS } = await import('pptxgenjs')
  const pptx = new PptxGenJS()
  // The file's properties, which PowerPoint and the Finder show: the deck's title, and no
  // author or subject rather than the library's name.
  pptx.title = title
  pptx.subject = ''
  pptx.author = ''
  pptx.defineLayout({
    name: 'DECK',
    width: pxToInches(page.width),
    height: pxToInches(page.height),
  })
  pptx.layout = 'DECK'
  // Each slide's lines, written as connectors once the library has written the file (INS-010).
  const connectors: SlideConnectors[] = []
  // Each slide's page number's line height in points, written once the library has written it.
  const numberLines: (number | undefined)[] = []
  const motion: SlideMotion[] = []
  let connectorCount = 0
  // pptxgenjs assigns IDs at XML serialization. Record every object an entrance creates using
  // its temporary object name, then restore that name once its actual ID is available.
  const objectsOf = (slide: PptxGenJS.Slide) =>
    (slide as unknown as { _slideObjects: { options?: { objectName?: string } }[] })._slideObjects
  const record = (
    slide: PptxGenJS.Slide,
    start: number,
    plan: SlideMotion | undefined,
    timing: EntranceTiming | undefined,
  ) => {
    if (!plan || !timing) return
    // What already enters apart, as an item of the frame, keeps its own entrance (LANG-045).
    for (const object of objectsOf(slide).slice(start))
      if (object.options && !hasMotion(object.options.objectName ?? ''))
        object.options.objectName = motionName(object.options.objectName ?? '', plan, timing)
  }
  /** A text shape whose items enter one at a time (LANG-045, EXP-009). */
  const recordParagraphs = (
    slide: PptxGenJS.Slide,
    start: number,
    plan: SlideMotion | undefined,
    paragraphs: readonly Paragraph[],
    frame: EntranceTiming | undefined,
    box: boolean,
  ) => {
    const object = objectsOf(slide)[start]
    if (!plan || !object?.options || !paragraphs.some((paragraph) => paragraph.entrance)) return
    const lines = paragraphs.map((p) => ({ timing: p.entrance ?? frame, count: paragraphCount(p) }))
    const name = object.options.objectName ?? ''
    object.options.objectName = paragraphMotionName(name, plan, lines, frame, box)
  }
  // What a page draws, on a slide or, for the decorations of a layout, on its slide layout.
  const draw = async (
    slide: PptxGenJS.Slide,
    measured: Pick<MeasuredSlide, 'frames' | 'images' | 'splitRules'>,
    lines: SlideConnectors,
    at: number,
    plan?: SlideMotion,
  ) => {
    for (const image of measured.images) {
      const picture = await imageFile(image)
      if (!picture) continue
      const start = image.entrance ? objectsOf(slide).length : 0
      slide.addImage(picture)
      record(slide, start, plan, image.entrance)
    }
    const drawFrame = async (frame: Frame) => {
      const place = {
        x: pxToInches(frame.x),
        y: pxToInches(frame.y),
        w: pxToInches(frame.w),
        h: pxToInches(frame.h),
        rotate: frame.r,
      }
      const look = frame.look ?? {}
      // Made anew for each shape, as the library rewrites a shadow's values in place.
      const outline = () => ({
        // A see-through fill keeps its colour and takes its alpha as the library's transparency,
        // in percent, which it writes as the colour's `a:alpha`.
        ...(look.fill
          ? {
              fill: {
                color: look.fill,
                ...(look.fillAlpha === undefined
                  ? {}
                  : { transparency: (1 - look.fillAlpha) * 100 }),
              },
            }
          : {}),
        ...(look.line
          ? {
              line: {
                color: look.line.color,
                width: pxToPoints(look.line.width),
              },
            }
          : {}),
        ...(look.shadow ? { shadow: shadowOf(look.shadow) } : {}),
      })
      const shape =
        look.shape === 'ellipse' ? 'ellipse' : look.shape === 'round' ? 'roundRect' : 'rect'
      // A round shape's corners as drawn, not PowerPoint's default of a sixth of its shorter side.
      const corners =
        shape === 'roundRect' && look.radius
          ? { rectRadius: cornerRadius(look.radius, frame.w, frame.h) }
          : {}
      const [first] = frame.paragraphs
      const outlined = Boolean(look.fill || look.line)
      // A line is a connector, held by the boxes it connects (INS-010): a placeholder now.
      if (frame.connector) {
        const name = placeholderName(connectorCount++)
        lines.lines.set(name, frame.connector)
        slide.addShape('line', { objectName: name, x: 0, y: 0, w: 0, h: 0 })
      }
      // A curve is a freeform through its points (LANG-031): a placeholder now.
      if (frame.curve) {
        const name = curvePlaceholderName(connectorCount++)
        lines.curves ??= new Map()
        lines.curves.set(name, frame.curve)
        slide.addShape('rect', { objectName: name, x: 0, y: 0, w: 0, h: 0 })
        return
      }
      // A box a line may hold on to is named by its id, on the shape that has its outline.
      let holder = frame.name ? holderName(frame.name) : undefined
      if (holder) lines.holders.set(holder, look.shape === 'ellipse' ? 'ellipse' : 'rect')
      const named = () => {
        const name = holder
        holder = undefined
        return name ? { objectName: name } : {}
      }
      // The text box starts where the text is drawn, as a figure's caption under its picture.
      const textTop = Math.min(frame.textTop ?? 0, frame.h)
      // The box's shape goes first when its text cannot carry it: with no text, as a shape
      // often is, with a bar down its left, as a note has, which goes over its fill, or with
      // its text box lower than the box.
      const apart = Boolean(look.bar || look.sides) || textTop > 0
      if (outlined && (!first || apart))
        slide.addShape(shape, {
          ...place,
          ...corners,
          ...outline(),
          ...named(),
        })
      if (look.bar)
        slide.addShape('rect', {
          ...place,
          w: pxToInches(look.bar.width),
          fill: { color: look.bar.color },
          line: { type: 'none' },
        })
      // A line on one side, as `border-bottom` draws it (LANG-004): a filled strip as thick as
      // the line, along the inside of that edge.
      for (const { side, color, width } of look.sides ?? [])
        slide.addShape('rect', {
          ...sideStrip(frame, side, width),
          fill: { color },
          line: { type: 'none' },
        })
      // The panel code is drawn on.
      for (const panel of frame.panels ?? [])
        slide.addShape('rect', {
          x: pxToInches(frame.x + panel.x),
          y: pxToInches(frame.y + panel.y),
          w: pxToInches(panel.w),
          h: pxToInches(panel.h),
          fill: { color: panel.fill },
          line: { type: 'none' },
        })
      // A rule, `***`, as the line it is drawn as (LANG-011).
      for (const rule of frame.rules ?? [])
        slide.addShape('line', {
          x: pxToInches(frame.x + rule.x),
          y: pxToInches(frame.y + rule.y),
          w: pxToInches(rule.w),
          h: 0,
          line: { color: rule.color, width: pxToPoints(rule.width) },
        })
      // A marker with a column of its own is a text of its own, left of the box's text (THM-008).
      // It is bold, or a rounded shape filled with its colour, when the theme's CSS draws it so.
      // It goes over the box's text box, which may be the box's filled shape (LANG-028).
      const marker = look.marker
      const drawMarker = () => {
        if (!marker) return
        slide.addText(marker.text, {
          x: pxToInches(frame.x + marker.x),
          y: pxToInches(frame.y + marker.y),
          w: pxToInches(marker.w),
          h: pxToInches(marker.h),
          rotate: frame.r,
          fontSize: pxToPoints(marker.fontSize),
          ...(first?.face ? { fontFace: first.face } : {}),
          ...(marker.color ? { color: marker.color } : {}),
          ...(marker.bold ? { bold: true } : {}),
          ...(marker.fill
            ? {
                shape: 'roundRect',
                fill: { color: marker.fill },
                rectRadius: cornerRadius(marker.radius ?? 0, marker.w, marker.h),
                align: 'center',
                valign: 'middle',
              }
            : { valign: 'top' }),
          margin: 0,
          fit: 'none',
          wrap: false,
        })
      }
      for (const picture of frame.pictures) {
        const start = objectsOf(slide).length
        if (picture.kind === 'chart') addChart(pptx, slide, picture)
        else slide.addImage(await pictureImage(picture, mathRenderer))
        // A formula in an item enters with that item (LANG-045, EXP-009).
        record(slide, start, plan, picture.entrance)
      }
      for (const table of frame.tables ?? []) addTable(slide, table, frame)
      if (!first) {
        drawMarker()
        return
      }
      if (frame.field === 'slide-number') {
        const color = first.runs.find((run) => run.color)?.color
        // Its box is as wide as the number the slide shows: ended where the number ends and
        // grown to the left, a number drawn wider, in another face or with more digits, stays on
        // one line and clear of the text after it, as LibreOffice wraps a placeholder's text.
        slide.slideNumber = {
          x: pxToInches(frame.x - frame.w),
          y: pxToInches(frame.y),
          w: pxToInches(frame.w * 2),
          align: 'right',
          h: pxToInches(frame.h),
          fontSize: pxToPoints(first.fontSize),
          ...(color ? { color } : {}),
          ...(first.face ? { fontFace: first.face } : {}),
          ...(first.runs.some((run) => run.bold) ? { bold: true } : {}),
          margin: 0,
        }
        numberLines[at] = first.lineHeight ? pxToPoints(first.lineHeight) : undefined
        return
      }
      // Set in from the box's sides as drawn; the space above is the first paragraph's own.
      // A callout is top-aligned by default (LANG-028). Explicit center/end alignment is carried
      // by look.middle and keeps the same vertical placement in PowerPoint.
      const inset = look.inset ?? { left: 0, right: 0 }
      // A frame centring its glyphs has insets of its own (RND-016).
      const glyph = frame.glyph
      const middle = glyph ? undefined : look.middle
      const spaced = middle
        ? frame.paragraphs.map((paragraph, index) =>
            index === 0
              ? {
                  ...paragraph,
                  spaceBefore: Math.max(0, paragraph.spaceBefore - middle.content),
                }
              : paragraph,
          )
        : frame.paragraphs
      // The space above the first paragraph is the text box's top inset, not the paragraph's
      // space before, which some readers of the file (LibreOffice) drop: the text starts as low
      // in the box either way, and centring or holding it at the foot comes out the same. A box
      // that holds its text in its middle keeps its insets even, as its padding is (LANG-028).
      const above = middle ? 0 : (spaced[0]?.spaceBefore ?? 0)
      const paragraphs = middle
        ? spaced
        : spaced.map((paragraph, index) =>
            index === 0 ? { ...paragraph, spaceBefore: 0 } : paragraph,
          )
      const text = objectsOf(slide).length
      slide.addText(textRuns(paragraphs), {
        ...place,
        ...named(),
        ...(textTop > 0
          ? {
              y: pxToInches(frame.y + textTop),
              h: pxToInches(frame.h - textTop),
            }
          : {}),
        ...(outlined && !apart ? { ...outline(), shape, ...corners } : {}),
        valign: middle ? (middle.end ? 'bottom' : 'middle') : (frame.anchor ?? 'top'),
        margin: [
          pxToPoints(inset.left),
          pxToPoints(inset.right),
          pxToPoints(glyph?.bottom ?? middle?.bottom ?? 0),
          pxToPoints(glyph?.top ?? (middle?.top ?? 0) + above),
        ],
        fit: 'none',
        wrap: !frame.oneLine,
      })
      recordParagraphs(slide, text, plan, paragraphs, frame.entrance, outlined && !apart)
      drawMarker()
    }
    for (const frame of measured.frames) {
      const start = frame.entrance ? objectsOf(slide).length : 0
      await drawFrame(frame)
      record(slide, start, plan, frame.entrance)
    }
    // The rules a ruled split draws between its regions, as lines (LANG-023).
    for (const rule of measured.splitRules ?? []) {
      const start = rule.entrance ? objectsOf(slide).length : 0
      slide.addShape('line', {
        x: pxToInches(rule.x1),
        y: pxToInches(rule.y1),
        w: pxToInches(rule.x2 - rule.x1),
        h: pxToInches(rule.y2 - rule.y1),
        line: { color: rule.color, width: pxToPoints(rule.width) },
      })
      record(slide, start, plan, rule.entrance)
    }
  }
  // Each layout's decorations go on a slide layout of its own (THM-016), which its slides use.
  const layouts = [
    ...new Set(slides.flatMap((measured) => (measured.layout ? [measured.layout] : []))),
  ]
  for (const layout of layouts) pptx.defineSlideMaster({ title: layout.name, objects: [] })
  let first: PptxGenJS.Slide | undefined
  for (const [at, measured] of slides.entries()) {
    await progress?.({ phase: 'write', page: at + 1, total: slides.length })
    const slide = pptx.addSlide(measured.layout ? { masterName: measured.layout.name } : {})
    first ??= slide
    const lines: SlideConnectors = { lines: new Map(), holders: new Map() }
    connectors.push(lines)
    if (measured.background) slide.background = { color: measured.background }
    // The lines along the page's edges, as filled strips inside them under all else (PAGE-008).
    for (const strip of pageEdgeStrips(page, measured.edges ?? []))
      slide.addShape('rect', {
        ...strip.place,
        fill: { color: strip.color },
        line: { type: 'none' },
      })
    const plan: SlideMotion = {
      entrances: [],
      ...(measured.transition ? { transition: measured.transition } : {}),
    }
    motion.push(plan)
    await draw(slide, measured, lines, at, plan)
    if (measured.notes) slide.addNotes(measured.notes)
  }
  // A slide layout is drawn on as a slide is: the library writes the shapes put on it into the
  // layout's part, with their pictures, as it does a slide's.
  const layoutConnectors = new Map<number, SlideConnectors>()
  const proto = first && Object.getPrototypeOf(first)
  for (const layout of layouts) {
    const all = (pptx as unknown as { slideLayouts: { _name: string }[] }).slideLayouts
    const index = all.findIndex((made) => made._name === layout.name)
    const made = all[index]
    if (!made || !proto) continue
    const lines: SlideConnectors = { lines: new Map(), holders: new Map() }
    layoutConnectors.set(index + 1, lines)
    await draw(Object.setPrototypeOf(made, proto) as PptxGenJS.Slide, layout, lines, -1)
  }
  await progress?.({ phase: 'finish' })
  return oneSettingsEach(
    (await pptx.write({ outputType: 'arraybuffer' })) as ArrayBuffer,
    connectors,
    numberLines,
    layoutConnectors,
    platform,
    motion,
    slides[0]?.palette,
    slides.map((slide) => slide.noteRuns),
  )
}
