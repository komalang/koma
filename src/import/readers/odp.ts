/**
 * OpenDocument presentations (`.odp`, LibreOffice Impress) into the imported form (IO-014).
 * `content.xml` gives the pages in order and their frames: a title frame becomes a heading, an
 * outline frame lists, a free text box or picture a box at its place, a table a table, and the
 * notes page presenter notes. Pictures come from `Pictures/`; the page size from `styles.xml`.
 */

import type { ImportInput } from '../importer'
import type { ImportedDeck, ImportedElement, ImportedRun, ImportedSlide, ImportedText } from '../ir'
import { ImportError } from '../ir'
import {
  attr,
  child,
  descendants,
  elements,
  is,
  isElement,
  path,
  textContent,
  type XmlElement,
} from '../xml'
import { openZip } from '../zip'
import {
  buildList,
  frameOf,
  hasText,
  type ListEntry,
  lengthMm,
  Parts,
  type PlaceholderHolder,
  placeholderRuns,
  readPage,
  resolvePart,
  safeLink,
  trimText,
  Warnings,
} from './common'
import { type Marks, orderedListStyles, pageSize, TEXT, textStyles } from './odp-styles'

const OFFICE = 'urn:oasis:names:tc:opendocument:xmlns:office:1.0'
const DRAW = 'urn:oasis:names:tc:opendocument:xmlns:drawing:1.0'
const PRESENTATION = 'urn:oasis:names:tc:opendocument:xmlns:presentation:1.0'
const TABLE = 'urn:oasis:names:tc:opendocument:xmlns:table:1.0'
const SVG = 'urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0'
const XLINK = 'http://www.w3.org/1999/xlink'
const ANIM = 'urn:oasis:names:tc:opendocument:xmlns:animation:1.0'
const MANIFEST = 'urn:oasis:names:tc:opendocument:xmlns:manifest:1.0'
const DC = 'http://purl.org/dc/elements/1.1/'

interface Context {
  readonly page: number
  readonly parts: Parts
  readonly warnings: Warnings
  readonly size: { readonly width: number; readonly height: number } | undefined
  readonly marks: ReadonlyMap<string, Marks>
  readonly orderedLists: ReadonlySet<string>
  /** Spaces `text:s` may still add, for the whole file, so a small file stays small (IO-015). */
  readonly spaces: { left: number }
}

interface Inline {
  readonly marks: Marks
  readonly link?: string | undefined
  readonly context: Context
  readonly into: ImportedRun[]
}

function push(state: Inline, text: string) {
  if (text) state.into.push({ ...state.marks, ...(state.link ? { link: state.link } : {}), text })
}

function linkIn(node: XmlElement, state: Inline): Inline {
  const href = attr(node, 'href', XLINK)
  const link = safeLink(href)
  if (href && !link) state.context.warnings.add('link-not-web', state.context.page)
  return { ...state, link: link ?? state.link }
}

function spaces(node: XmlElement, context: Context): number {
  const asked = Math.max(1, Number(attr(node, 'c', TEXT) ?? 1) || 1)
  const given = Math.max(1, Math.min(asked, context.spaces.left))
  context.spaces.left -= given
  return given
}

function inline(element: XmlElement, state: Inline) {
  for (const node of element.children) {
    if (!isElement(node)) push(state, node.replace(/\s+/g, ' '))
    else if (is(node, TEXT, 's')) push(state, ' '.repeat(spaces(node, state.context)))
    else if (is(node, TEXT, 'tab')) push(state, '\t')
    else if (is(node, TEXT, 'line-break')) state.into.push({ text: '\n' })
    else if (is(node, TEXT, 'span')) {
      const marks = state.context.marks.get(attr(node, 'style-name', TEXT) ?? '')
      inline(node, { ...state, marks: { ...state.marks, ...marks } })
    } else if (is(node, TEXT, 'a')) inline(node, linkIn(node, state))
    else if (!is(node, TEXT, 'note') && !is(node, OFFICE, 'annotation')) inline(node, state)
  }
}

/** A paragraph's or heading's text with its marks. */
function textOf(paragraph: XmlElement, context: Context): ImportedText {
  const into: ImportedRun[] = []
  const marks = context.marks.get(attr(paragraph, 'style-name', TEXT) ?? '') ?? {}
  inline(paragraph, { marks, context, into })
  return trimText(into)
}

const isParagraph = (node: XmlElement) => is(node, TEXT, 'p') || is(node, TEXT, 'h')

/** The paragraphs directly in `parent` as one text, each on its own line. */
function linesOf(parent: XmlElement, context: Context): ImportedRun[] {
  const lines: ImportedRun[] = []
  for (const paragraph of elements(parent).filter(isParagraph)) {
    const text = textOf(paragraph, context)
    if (!hasText(text)) continue
    if (lines.length) lines.push({ text: '\n' })
    lines.push(...text)
  }
  return lines
}

function listEntries(
  list: XmlElement,
  level: number,
  context: Context,
  ordered: boolean,
  into: ListEntry[],
) {
  const style = attr(list, 'style-name', TEXT)
  const numbered = style ? context.orderedLists.has(style) : ordered
  for (const item of elements(list)) {
    if (!is(item, TEXT, 'list-item') && !is(item, TEXT, 'list-header')) continue
    const lines = linesOf(item, context)
    if (lines.length) into.push({ level, ordered: numbered, text: lines })
    for (const nested of elements(item, TEXT, 'list'))
      listEntries(nested, level + 1, context, numbered, into)
  }
}

/** The paragraphs, headings and lists of a text box. */
function blocksOf(box: XmlElement | undefined, context: Context): ImportedElement[] {
  const blocks: ImportedElement[] = []
  for (const node of elements(box)) {
    if (is(node, TEXT, 'p') || is(node, TEXT, 'h')) {
      const text = textOf(node, context)
      if (hasText(text)) blocks.push({ kind: 'paragraph', text })
    } else if (is(node, TEXT, 'list')) {
      const entries: ListEntry[] = []
      listEntries(node, 0, context, false, entries)
      const list = buildList(entries)
      if (list) blocks.push(list)
    }
  }
  return blocks
}

function tableOf(table: XmlElement, context: Context): ImportedElement | undefined {
  const rows = descendants(table, TABLE, 'table-row').map((row) =>
    elements(row)
      .filter((cell) => is(cell, TABLE, 'table-cell') || is(cell, TABLE, 'covered-table-cell'))
      .map((cell) => linesOf(cell, context)),
  )
  const [header, ...body] = rows
  return header ? { kind: 'table', header, rows: body } : undefined
}

function frameAt(element: XmlElement, context: Context) {
  return frameOf(
    context.size,
    lengthMm(attr(element, 'x', SVG)),
    lengthMm(attr(element, 'y', SVG)),
    lengthMm(attr(element, 'width', SVG)),
    lengthMm(attr(element, 'height', SVG)),
  )
}

const boxed = (
  element: XmlElement,
  blocks: ImportedElement[],
  context: Context,
): ImportedElement[] => {
  const frame = frameAt(element, context)
  return frame ? [{ kind: 'box', frame, elements: blocks }] : blocks
}

const SKIPPED_CLASSES = new Set([
  'page-number',
  'footer',
  'header',
  'date-time',
  'notes',
  'handout',
])

interface Placed {
  /** Title frames go first, then everything else in the order it is drawn. */
  readonly title: boolean
  readonly elements: ImportedElement[]
  /** The placeholder the elements fill, for slot inference (IO-021). */
  readonly holder?: PlaceholderHolder
}

/** What the placeholder classes whose content flows are for. */
const ROLES: Readonly<Record<string, PlaceholderHolder['role']>> = {
  title: 'title',
  subtitle: 'subtitle',
  outline: 'body',
  graphic: 'picture',
  table: 'body',
}

function textFrame(
  frame: XmlElement,
  box: XmlElement,
  kind: string | undefined,
  context: Context,
): Placed {
  if (kind === 'title') {
    const text = linesOf(box, context)
    return { title: true, elements: text.length ? [{ kind: 'heading', level: 1, text }] : [] }
  }
  const blocks = blocksOf(box, context)
  if (kind === 'subtitle' || kind === 'outline') return { title: false, elements: blocks }
  return { title: false, elements: blocks.length ? boxed(frame, blocks, context) : [] }
}

/** The frame's first picture Koma can show; a placeholder's picture flows, others keep their place. */
async function pictureFrame(frame: XmlElement, kind: string | undefined, context: Context) {
  for (const image of elements(frame, DRAW, 'image')) {
    const href = attr(image, 'href', XLINK) ?? ''
    if (/^[a-z][a-z0-9+.-]*:/i.test(href)) {
      context.warnings.add('picture-linked-left-out', { path: href }, context.page)
      return []
    }
    const target = resolvePart('', href)
    const asset = target && (await context.parts.picture(target, context.page, context.warnings))
    if (!asset) continue
    const alt = textContent(child(frame, SVG, 'desc') ?? child(frame, SVG, 'title')).trim()
    const picture: ImportedElement = { kind: 'image', asset, alt }
    return kind === 'graphic' ? [picture] : boxed(frame, [picture], context)
  }
  return undefined
}

async function readFrame(frame: XmlElement, context: Context): Promise<Placed> {
  const placed = await frameContent(frame, context)
  const role = ROLES[attr(frame, 'class', PRESENTATION) ?? '']
  const flowing = placed.elements.every((element) => element.kind !== 'box')
  if (!role || !flowing || placed.elements.length === 0) return placed
  const at = frameAt(frame, context)
  return { ...placed, holder: { role, ...(at && { frame: at }) } }
}

async function frameContent(frame: XmlElement, context: Context): Promise<Placed> {
  const kind = attr(frame, 'class', PRESENTATION)
  if (kind && SKIPPED_CLASSES.has(kind)) return { title: false, elements: [] }
  const box = child(frame, DRAW, 'text-box')
  if (box) return textFrame(frame, box, kind, context)
  const table = child(frame, TABLE, 'table')
  const element = table && tableOf(table, context)
  if (element) return { title: false, elements: [element] }
  const picture = await pictureFrame(frame, kind, context)
  if (picture) return { title: false, elements: picture }
  if (child(frame, DRAW, 'plugin')) context.warnings.add('media', context.page)
  else if (child(frame, DRAW, 'object') || child(frame, DRAW, 'object-ole'))
    context.warnings.add('charts-and-objects', context.page)
  return { title: false, elements: [] }
}

async function readShapes(parent: XmlElement, context: Context): Promise<Placed[]> {
  const placed: Placed[] = []
  for (const node of elements(parent)) {
    const drawn = node.ns === DRAW
    if (is(node, DRAW, 'frame')) placed.push(await readFrame(node, context))
    else if (is(node, DRAW, 'g')) placed.push(...(await readShapes(node, context)))
    else if (is(node, PRESENTATION, 'notes') || is(node, OFFICE, 'forms') || is(node, ANIM, 'par'))
      continue
    else if (drawn) {
      const blocks = blocksOf(node, context)
      if (blocks.length) placed.push({ title: false, elements: boxed(node, blocks, context) })
      else context.warnings.add('shapes-without-text', context.page)
    }
  }
  return placed
}

async function readSlide(page: XmlElement, context: Context): Promise<ImportedSlide> {
  const placed = await readShapes(page, context)
  if (child(page, ANIM, 'par')) context.warnings.add('animations', context.page)
  const ordered = [...placed.filter((item) => item.title), ...placed.filter((item) => !item.title)]
  const slideElements = ordered.flatMap((item) => item.elements)
  const placeholders = placeholderRuns(
    ordered.map((item) => ({ ...item, count: item.elements.length })),
  )
  const notesFrame = elements(child(page, PRESENTATION, 'notes'), DRAW, 'frame').find(
    (frame) => attr(frame, 'class', PRESENTATION) === 'notes',
  )
  const notes = elements(child(notesFrame, DRAW, 'text-box'))
    .filter((node) => is(node, TEXT, 'p') || is(node, TEXT, 'h'))
    .map((paragraph) =>
      textOf(paragraph, context)
        .map((run) => run.text)
        .join(''),
    )
    .filter((line) => line.trim() !== '')
    .join('\n\n')
  return {
    elements: slideElements,
    ...(placeholders.length ? { placeholders } : {}),
    ...(notes ? { notes } : {}),
  }
}

/** Reads an OpenDocument presentation (IO-014); refuses an encrypted or damaged one clearly. */
export async function readOdp(input: ImportInput): Promise<ImportedDeck> {
  const parts = new Parts(await openZip(input.bytes))
  const manifest = await parts.xml('META-INF/manifest.xml')
  if (descendants(manifest, MANIFEST, 'encryption-data').length > 0)
    throw new ImportError(
      'unreadable',
      `${input.name} is password-protected; save it without a password and import that`,
    )
  const content = await parts.xml('content.xml')
  const presentation = path(content, OFFICE, 'body', 'presentation')
  if (!is(content, OFFICE, 'document-content') || !presentation)
    throw new ImportError('unreadable', `${input.name} has no OpenDocument presentation in it`)
  const styles = await parts.xml('styles.xml')
  const pages = elements(presentation, DRAW, 'page')
  const size = pageSize(styles, attr(pages[0], 'master-page-name', DRAW))
  const warnings = new Warnings()
  const automatic = child(content, OFFICE, 'automatic-styles')
  const marks = textStyles(
    child(styles, OFFICE, 'styles'),
    child(styles, OFFICE, 'automatic-styles'),
    automatic,
  )
  const orderedLists = orderedListStyles(styles, automatic)
  const slides: ImportedSlide[] = []
  const spaces = { left: 100_000 }
  for (const [index, element] of pages.entries()) {
    const page = index + 1
    const context: Context = { page, parts, warnings, size, marks, orderedLists, spaces }
    slides.push(await readPage(page, warnings, () => readSlide(element, context), { elements: [] }))
  }
  const meta = path(await parts.xml('meta.xml'), OFFICE, 'meta')
  const title = textContent(child(meta, DC, 'title')).trim()
  const author = textContent(child(meta, DC, 'creator')).trim()
  return {
    format: { id: 'odp' },
    metadata: {
      ...(title ? { title } : {}),
      ...(author ? { author } : {}),
      ...(size ? { aspectRatio: size } : {}),
    },
    slides,
    assets: parts.assets,
    warnings: warnings.list,
  }
}
