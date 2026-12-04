/**
 * PowerPoint (`.pptx`) into the imported form (IO-013): what Google Slides, Canva and Keynote
 * also export. The archive is read through the shared ZIP guards (IO-011) and every part through
 * the safe XML reader (IO-015). Slide order and proportions come from the presentation; titles
 * become headings, body placeholders lists, free text boxes and pictures boxes at their place,
 * tables tables, and the notes page presenter notes. What has no Koma form is a warning.
 */
import type { ImportInput } from '../importer'
import type { ImportedDeck, ImportedElement, ImportedPlaceholderRole, ImportedSlide } from '../ir'
import { ImportError } from '../ir'
import { attr, child, elements, is, path, textContent, type XmlElement } from '../xml'
import { openZip } from '../zip'
import {
  frameOf,
  Parts,
  type PlaceholderHolder,
  placeholderRuns,
  readPage,
  Warnings,
} from './common'
import {
  ofType,
  P,
  type PlaceholderKey,
  placeholderKey,
  relationships,
  roleOf,
  slideLayout,
} from './pptx-layout'
import {
  A,
  blocksOf,
  compatible,
  joined,
  paragraphsOf,
  plainText,
  R,
  type TextContext,
  tableOf,
} from './pptx-text'

const DC = 'http://purl.org/dc/elements/1.1/'

/** The first bytes of an OLE compound file: an encrypted `.pptx`, or an old binary `.ppt`. */
const OLE_MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1] as const

/** Child coordinates to the slide's: x' = x * sx + tx. */
interface Transform {
  readonly sx: number
  readonly sy: number
  readonly tx: number
  readonly ty: number
}
const IDENTITY: Transform = { sx: 1, sy: 1, tx: 0, ty: 0 }
const num = (element: XmlElement | undefined, name: string) =>
  Number(attr(element, name) ?? Number.NaN)

interface SlideContext extends TextContext {
  readonly parts: Parts
  readonly size: { readonly width: number; readonly height: number } | undefined
  /** Where the layout or master puts a placeholder the slide does not place. */
  readonly inherited?: (key: PlaceholderKey) => XmlElement | undefined
}

function frame(xfrm: XmlElement | undefined, transform: Transform, context: SlideContext) {
  const off = child(xfrm, A, 'off')
  const ext = child(xfrm, A, 'ext')
  if (!off) return undefined
  const x = num(off, 'x') * transform.sx + transform.tx
  const y = num(off, 'y') * transform.sy + transform.ty
  const w = num(ext, 'cx') * transform.sx
  const h = num(ext, 'cy') * transform.sy
  return frameOf(context.size, x, y, w, h)
}

function groupTransform(group: XmlElement, outer: Transform): Transform {
  const xfrm = path(group, P, 'grpSpPr')
  const a = child(xfrm, A, 'xfrm')
  const off = child(a, A, 'off')
  const ext = child(a, A, 'ext')
  const chOff = child(a, A, 'chOff')
  const chExt = child(a, A, 'chExt')
  const sx = num(chExt, 'cx') > 0 ? num(ext, 'cx') / num(chExt, 'cx') : 1
  const sy = num(chExt, 'cy') > 0 ? num(ext, 'cy') / num(chExt, 'cy') : 1
  const tx = (num(off, 'x') || 0) - (num(chOff, 'x') || 0) * sx
  const ty = (num(off, 'y') || 0) - (num(chOff, 'y') || 0) * sy
  if (![sx, sy, tx, ty].every(Number.isFinite)) return outer
  return {
    sx: sx * outer.sx,
    sy: sy * outer.sy,
    tx: tx * outer.sx + outer.tx,
    ty: ty * outer.sy + outer.ty,
  }
}

interface Placed {
  /** Title placeholders go first, then everything else in the order it is drawn. */
  readonly title: boolean
  readonly element: ImportedElement
  /** The placeholder it came from; the elements of one share the same object. */
  readonly holder?: PlaceholderHolder
}

/** A placeholder's role and frame: its own position, else the one its layout gives it. */
function holderOf(
  ph: XmlElement,
  own: { readonly xfrm: XmlElement | undefined; readonly transform: Transform },
  context: SlideContext,
  role?: ImportedPlaceholderRole,
): PlaceholderHolder {
  const key = placeholderKey(ph)
  const placed =
    frame(own.xfrm, own.transform, context) ?? frame(context.inherited?.(key), IDENTITY, context)
  return { role: role ?? roleOf(key.type), ...(placed && { frame: placed }) }
}

const SKIPPED_PLACEHOLDERS = new Set(['dt', 'ftr', 'sldNum', 'hdr'])

function hasEffects(shapeProperties: XmlElement | undefined) {
  return (
    elements(child(shapeProperties, A, 'effectLst')).length > 0 ||
    !!child(shapeProperties, A, 'scene3d') ||
    !!child(shapeProperties, A, 'sp3d')
  )
}

function readShape(shape: XmlElement, transform: Transform, context: SlideContext): Placed[] {
  const placeholder = path(shape, P, 'nvSpPr', 'nvPr', 'ph')
  const type = placeholder ? (attr(placeholder, 'type') ?? 'obj') : undefined
  if (type && SKIPPED_PLACEHOLDERS.has(type)) return []
  const properties = child(shape, P, 'spPr')
  if (hasEffects(properties)) context.warnings.add('shape-effects', context.page)
  const paragraphs = paragraphsOf(child(shape, P, 'txBody'), context)
  const holder =
    placeholder && holderOf(placeholder, { xfrm: child(properties, A, 'xfrm'), transform }, context)
  if (type === 'title' || type === 'ctrTitle') {
    const text = joined(paragraphs)
    return text.length
      ? [{ title: true, element: { kind: 'heading', level: 1, text }, ...(holder && { holder }) }]
      : []
  }
  if (type) {
    const blocks = blocksOf(paragraphs, type !== 'subTitle')
    return blocks.map((element) => ({ title: false, element, ...(holder && { holder }) }))
  }
  const blocks = blocksOf(paragraphs, false)
  if (blocks.length === 0) {
    context.warnings.add('shapes-without-text', context.page)
    return []
  }
  const placed = frame(child(properties, A, 'xfrm'), transform, context)
  if (!placed) return blocks.map((element) => ({ title: false, element }))
  return [{ title: false, element: { kind: 'box', frame: placed, elements: blocks } }]
}

async function readPicture(picture: XmlElement, transform: Transform, context: SlideContext) {
  const properties = path(picture, P, 'nvPicPr', 'nvPr')
  if (
    child(properties, A, 'videoFile') ||
    child(properties, A, 'audioFile') ||
    child(properties, A, 'quickTimeFile') ||
    elements(child(properties, P, 'extLst')).some((ext) =>
      elements(ext).some((node) => node.name === 'media'),
    )
  ) {
    context.warnings.add('media', context.page)
    return []
  }
  const blip = path(picture, P, 'blipFill')
  const reference = child(blip, A, 'blip')
  const linked = attr(reference, 'link', R)
  const id = attr(reference, 'embed', R)
  const rel = id ? context.rels.get(id) : undefined
  if (linked || rel?.external) {
    const target = context.rels.get(linked ?? id ?? '')?.target ?? 'a picture'
    context.warnings.add('picture-linked-left-out', { path: target }, context.page)
    return []
  }
  if (!rel) return []
  const asset = await context.parts.picture(rel.target, context.page, context.warnings)
  if (!asset) return []
  const naming = path(picture, P, 'nvPicPr', 'cNvPr')
  const alt = attr(naming, 'descr') ?? attr(naming, 'title') ?? ''
  const image: ImportedElement = { kind: 'image', asset, alt }
  const xfrm = child(child(picture, P, 'spPr'), A, 'xfrm')
  const ph = path(properties, P, 'ph')
  if (ph)
    return [
      {
        title: false,
        element: image,
        holder: holderOf(ph, { xfrm, transform }, context, 'picture'),
      },
    ]
  const placed = frame(xfrm, transform, context)
  const element: ImportedElement = placed
    ? { kind: 'box', frame: placed, elements: [image] }
    : image
  return [{ title: false, element }]
}

const GRAPHIC_KINDS: Readonly<Record<string, 'charts' | 'smartart' | 'embedded-objects'>> = {
  chart: 'charts',
  chartex: 'charts',
  diagram: 'smartart',
  ole: 'embedded-objects',
}

function readGraphic(graphic: XmlElement, context: SlideContext): Placed[] {
  const data = path(graphic, A, 'graphic', 'graphicData')
  const uri = attr(data, 'uri') ?? ''
  const table = child(data, A, 'tbl')
  if (table) {
    const element = tableOf(table, context)
    const ph = path(graphic, P, 'nvGraphicFramePr', 'nvPr', 'ph')
    const holder =
      ph && holderOf(ph, { xfrm: child(graphic, P, 'xfrm'), transform: IDENTITY }, context)
    return element ? [{ title: false, element, ...(holder && { holder }) }] : []
  }
  const kind = uri.slice(uri.lastIndexOf('/') + 1)
  context.warnings.add(GRAPHIC_KINDS[kind] ?? 'embedded-object', context.page)
  return []
}

async function readTree(
  tree: XmlElement,
  transform: Transform,
  context: SlideContext,
): Promise<Placed[]> {
  const placed: Placed[] = []
  for (const node of compatible(elements(tree))) {
    if (is(node, P, 'sp')) placed.push(...readShape(node, transform, context))
    else if (is(node, P, 'pic')) placed.push(...(await readPicture(node, transform, context)))
    else if (is(node, P, 'graphicFrame')) placed.push(...readGraphic(node, context))
    else if (is(node, P, 'grpSp'))
      placed.push(...(await readTree(node, groupTransform(node, transform), context)))
    else if (is(node, P, 'cxnSp')) context.warnings.add('connectors', context.page)
    else if (is(node, P, 'contentPart')) context.warnings.add('ink', context.page)
  }
  return placed
}

async function readSlide(
  parts: Parts,
  part: string,
  context: Omit<SlideContext, 'rels'>,
): Promise<ImportedSlide> {
  const slide = await parts.xml(part)
  if (!slide) throw new ImportError('unreadable', `${part} is missing`)
  const rels = await relationships(parts, part)
  const { kind, inherited } = await slideLayout(parts, rels)
  const slideContext: SlideContext = { ...context, rels, inherited }
  const tree = path(slide, P, 'cSld', 'spTree')
  const placed = tree ? await readTree(tree, IDENTITY, slideContext) : []
  if (elements(path(slide, P, 'timing', 'tnLst')).length > 0)
    context.warnings.add('animations', context.page)
  if (child(slide, P, 'transition')) context.warnings.add('transition', context.page)
  const ordered = [...placed.filter((item) => item.title), ...placed.filter((item) => !item.title)]
  const slideElements = ordered.map((item) => item.element)
  const placeholders = placeholderRuns(ordered.map(({ holder }) => ({ count: 1, holder })))
  const planning = {
    ...(placeholders.length ? { placeholders } : {}),
    ...(kind ? { sourceLayout: kind } : {}),
  }
  const notesPart = ofType(rels, 'notesSlide')
  let notes = ''
  if (notesPart) {
    const notesSlide = await parts.xml(notesPart)
    const notesRels = await relationships(parts, notesPart)
    const body = elements(path(notesSlide, P, 'cSld', 'spTree'), P, 'sp').find(
      (shape) => attr(path(shape, P, 'nvSpPr', 'nvPr', 'ph'), 'type') === 'body',
    )
    notes = plainText(child(body, P, 'txBody'), { ...context, rels: notesRels })
  }
  return { elements: slideElements, ...planning, ...(notes ? { notes } : {}) }
}

async function metadata(parts: Parts, warnings: Warnings) {
  const core = await parts.xml('docProps/core.xml').catch((error: unknown) => {
    if (error instanceof ImportError && error.reason === 'unsafe-archive') throw error
    warnings.add('properties-unreadable')
    return undefined
  })
  const title = textContent(child(core, DC, 'title')).trim()
  const author = textContent(child(core, DC, 'creator')).trim()
  return { ...(title ? { title } : {}), ...(author ? { author } : {}) }
}

/** Reads a PowerPoint file (IO-013); refuses an encrypted or damaged one with a clear error. */
export async function readPptx(input: ImportInput): Promise<ImportedDeck> {
  if (OLE_MAGIC.every((byte, at) => input.bytes[at] === byte))
    throw new ImportError(
      'unreadable',
      `${input.name} is password-protected or an old binary PowerPoint (.ppt) file; save it without a password as .pptx and import that`,
    )
  const parts = new Parts(await openZip(input.bytes))
  const warnings = new Warnings()
  const packageRels = await relationships(parts, '')
  const presentationPart = ofType(packageRels, 'officeDocument') ?? 'ppt/presentation.xml'
  const presentation = await parts.xml(presentationPart)
  if (!is(presentation, P, 'presentation'))
    throw new ImportError('unreadable', `${input.name} has no PowerPoint presentation in it`)
  const rels = await relationships(parts, presentationPart)
  const slideSize = child(presentation, P, 'sldSz')
  const width = num(slideSize, 'cx')
  const height = num(slideSize, 'cy')
  const size = width > 0 && height > 0 ? { width, height } : undefined
  const order = elements(child(presentation, P, 'sldIdLst'), P, 'sldId')
    .map((slide) => rels.get(attr(slide, 'id', R) ?? ''))
    .filter((rel) => rel && !rel.external)
    .map((rel) => rel?.target ?? '')
  const slides: ImportedSlide[] = []
  for (const [index, part] of order.entries()) {
    const page = index + 1
    slides.push(
      await readPage(
        page,
        warnings,
        () => readSlide(parts, part, { page, parts, size, warnings }),
        { elements: [] },
      ),
    )
  }
  return {
    format: { id: 'pptx' },
    metadata: { ...(await metadata(parts, warnings)), ...(size ? { aspectRatio: size } : {}) },
    slides,
    assets: parts.assets,
    warnings: warnings.list,
  }
}
