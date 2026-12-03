/**
 * What the readers share (IO-013, IO-014, IO-017, IO-018, IO-020): reading archive parts as XML,
 * carrying pictures as assets, the size and depth caps of untrusted text, keeping only safe links
 * and picture paths, collecting warnings by page, runs of text, and building nested lists.
 * Nothing here runs, fetches or opens what a file names; it only decides what to keep.
 */
import { decodeText, type ImportInput } from '../importer'
import type {
  ImportedAsset,
  ImportedElement,
  ImportedList,
  ImportedPlaceholder,
  ImportedRun,
  ImportedText,
  ImportWarning,
} from '../ir'
import { ImportError } from '../ir'
import { type ImportWarningArgs, type ImportWarningCode, importWarning } from '../warnings'
import { parseXml, type XmlElement } from '../xml'
import type { ImportZip } from '../zip'

/** The largest text file a reader takes (IO-020). */
export const TEXT_LIMIT = 8 * 1024 * 1024
/** The most pages one import makes (IO-020). */
export const PAGE_LIMIT = 2000
/** The most warnings one import lists; one more says how many were left out. */
const WARNING_LIMIT = 500

/** The picture types a `.komadoc` carries; others are left out with a warning. */
const PICTURE_TYPES: Readonly<Record<string, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  webp: 'image/webp',
  avif: 'image/avif',
}

const basename = (path: string) => path.slice(path.lastIndexOf('/') + 1)

/**
 * A relative reference resolved against the folder `from` inside the archive; undefined when it
 * leaves the archive or is not a path at all.
 */
export function resolvePart(from: string, target: string): string | undefined {
  let reference: string
  try {
    reference = decodeURI(target.split('#')[0] ?? '')
  } catch {
    return undefined
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(reference) || reference.includes('\\')) return undefined
  const parts = reference.startsWith('/') ? [] : from.split('/').filter(Boolean)
  for (const part of reference.split('/')) {
    if (part === '' || part === '.') continue
    if (part === '..') {
      if (parts.length === 0) return undefined
      parts.pop()
    } else parts.push(part)
  }
  return parts.length ? parts.join('/') : undefined
}

/** A link a page may keep: web or mail, one word without control characters, never a script. */
export function safeLink(target: string | undefined): string | undefined {
  const link = target?.trim()
  // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are refused
  if (!link || /[\u0000-\u001f\u007f]/.test(link)) return undefined
  return /^(?:https?:\/\/|mailto:)\S+$/i.test(link) ? link : undefined
}

/** The file's text, refused when it is too large or not UTF-8. */
export function untrustedText(input: ImportInput, label: string): string {
  if (input.bytes.length > TEXT_LIMIT)
    throw new ImportError(
      'unreadable',
      `${input.name} is larger than the ${TEXT_LIMIT / 1024 / 1024} MB a ${label} import reads`,
    )
  const text = decodeText(input.bytes)
  if (text === undefined)
    throw new ImportError('unreadable', `${input.name} is not a valid UTF-8 ${label} file`)
  return text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
}

/** A file's own words in a warning: one line, no control characters, at most 80 characters. */
export function quote(text: string): string {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what it removes
  const line = text.replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').trim()
  return line.length > 80 ? `${line.slice(0, 79)}…` : line
}

/** One import's warnings, each said once per page, the ones past `WARNING_LIMIT` counted. */
export class Warnings {
  /** The 1-based page being read, which `add` uses when it is given none. */
  page: number | undefined
  readonly #list: ImportWarning[] = []
  readonly #seen = new Set<string>()
  #over = 0

  /** Records a warning by its code (IO-023), on the page given or else the one being read. */
  add<C extends ImportWarningCode>(code: C, ...args: ImportWarningArgs<C>): void {
    const warning = importWarning(code, ...args)
    const page = warning.page ?? this.page
    const key = `${page ?? 0}\u0000${warning.kind}\u0000${warning.summary}`
    if (this.#seen.has(key)) return
    this.#seen.add(key)
    if (this.#list.length >= WARNING_LIMIT) {
      this.#over++
      return
    }
    this.#list.push(page === undefined ? warning : { ...warning, page })
  }

  get list(): ImportWarning[] {
    return capped(this.#list, this.#over)
  }
}

/** At most `WARNING_LIMIT` warnings, and one more counting the rest. */
export function capped(warnings: readonly ImportWarning[], over = 0): ImportWarning[] {
  const rest = over + Math.max(0, warnings.length - WARNING_LIMIT)
  const kept = warnings.slice(0, WARNING_LIMIT)
  return rest ? [...kept, importWarning('more-warnings', { count: rest })] : kept
}

/**
 * A picture path kept as a link beside the document (IO-012): relative and inside the
 * document's folder. A scheme (`http:`, `data:`, `javascript:`, `file:`), an absolute path, a
 * `..` segment, written or percent-encoded, a backslash or a control character is refused, so
 * the import never points outside the folder it came from nor at the network.
 */
export function safePicturePath(source: string): string | undefined {
  const path = source.trim()
  if (!path || path.length > 512) return undefined
  // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are refused
  if (/[\u0000-\u001f\u007f\\"]/.test(path)) return undefined
  if (/^[a-z][a-z\d+.-]*:/i.test(path) || /^[/~]/.test(path)) return undefined
  let decoded: string
  try {
    decoded = decodeURIComponent(path.replace(/[?#].*$/, ''))
  } catch {
    return undefined
  }
  if (/[\\:]/.test(decoded) || decoded.startsWith('/')) return undefined
  if (decoded.split('/').some((segment) => segment === '..')) return undefined
  return path
}

/** Koma for a picture kept as a link (IO-012): its path and alternative text quoted. */
export function linkedPicture(path: string, alt: string): string {
  const quoted = (value: string) => `"${value.replace(/["\\]/g, '\\$&')}"`
  return `[image src=${quoted(path)} alt=${quoted(alt.replace(/\s+/g, ' ').trim())}:]`
}

/** Parts read once and parsed once; a missing part is undefined. */
export class Parts {
  readonly #zip: ImportZip
  readonly #parsed = new Map<string, Promise<XmlElement | undefined>>()
  readonly #assets = new Map<string, ImportedAsset>()
  constructor(zip: ImportZip) {
    this.#zip = zip
  }
  has(path: string) {
    return this.#zip.has(path)
  }
  xml(path: string): Promise<XmlElement | undefined> {
    let parsed = this.#parsed.get(path)
    if (!parsed) {
      parsed = this.#zip.has(path)
        ? this.#zip.readText(path).then((text) => parseXml(text, path))
        : Promise.resolve(undefined)
      this.#parsed.set(path, parsed)
    }
    return parsed
  }
  /**
   * The picture at `path` as an asset, its id the path; undefined, with a warning, when the
   * archive lacks it or Koma cannot show its type.
   */
  async picture(path: string, page: number, warnings: Warnings): Promise<string | undefined> {
    if (this.#assets.has(path)) return path
    if (!this.#zip.has(path)) {
      warnings.add('picture-missing', { name: basename(path) }, page)
      return undefined
    }
    const extension = path.slice(path.lastIndexOf('.') + 1).toLowerCase()
    const mediaType = PICTURE_TYPES[extension]
    if (!mediaType) {
      warnings.add('picture-type', { extension }, page)
      return undefined
    }
    const bytes = await this.#zip.read(path)
    this.#assets.set(path, { id: path, name: basename(path), bytes, mediaType })
    return path
  }
  get assets(): ImportedAsset[] {
    return [...this.#assets.values()]
  }
}

/**
 * Reads one page; a page that cannot be read becomes an empty page and a warning, except an
 * unsafe part, which refuses the whole file (IO-015).
 */
export async function readPage<T>(
  page: number,
  warnings: Warnings,
  read: () => Promise<T>,
  empty: T,
): Promise<T> {
  try {
    return await read()
  } catch (error) {
    if (error instanceof ImportError && error.reason === 'unsafe-archive') throw error
    warnings.add('page-unreadable', { reason: (error as Error).message }, page)
    return empty
  }
}

export interface ListEntry {
  /** 0 for the outermost level. */
  readonly level: number
  readonly ordered: boolean
  readonly text: ImportedText
}

interface Building {
  readonly ordered: boolean
  readonly items: { text: ImportedText; children?: Building }[]
}

const freeze = (list: Building): ImportedList => ({
  kind: 'list',
  ordered: list.ordered,
  items: list.items.map((item) =>
    item.children ? { text: item.text, children: freeze(item.children) } : { text: item.text },
  ),
})

/** Consecutive entries as one list, nested by level; a jump of several levels nests once. */
export function buildList(entries: readonly ListEntry[]): ImportedList | undefined {
  const [first] = entries
  if (!first) return undefined
  const root: Building = { ordered: first.ordered, items: [] }
  const stack: { list: Building; level: number }[] = [{ list: root, level: first.level }]
  for (const entry of entries) {
    while (stack.length > 1 && entry.level < (stack.at(-1)?.level ?? 0)) stack.pop()
    const top = stack.at(-1) ?? { list: root, level: first.level }
    const parent = top.list.items.at(-1)
    if (entry.level > top.level && parent) {
      parent.children ??= { ordered: entry.ordered, items: [] }
      stack.push({ list: parent.children, level: entry.level })
      parent.children.items.push({ text: entry.text })
    } else top.list.items.push({ text: entry.text })
  }
  return freeze(root)
}

type Marks = Omit<ImportedRun, 'text'>

const MARKS = ['bold', 'italic', 'underline', 'strike', 'code', 'math'] as const

const sameMarks = (a: Marks, b: Marks) =>
  MARKS.every((mark) => !!a[mark] === !!b[mark]) && a.link === b.link

/**
 * Runs built up in reading order, neighbours with the same marks joined. A reader hands it text
 * with its source's white space already turned into spaces; a space after a space or a line
 * break, or at the start, is dropped.
 */
export class RunBuilder {
  readonly runs: ImportedRun[] = []

  add(text: string, marks: Marks = {}): void {
    const last = this.runs.at(-1)
    const kept =
      marks.math || marks.code || (last && !/[ \n]$/.test(last.text))
        ? text
        : text.replace(/^ +/, '')
    if (!kept) return
    if (last && !last.math && !marks.math && sameMarks(last, marks))
      this.runs[this.runs.length - 1] = { ...last, text: last.text + kept }
    else this.runs.push({ ...marks, text: kept })
  }
}

/** Whether text has anything to show. */
export const hasText = (text: ImportedText) =>
  text.some((run) => run.text.trim() !== '' || (run.math && run.text !== ''))

/** Spaces around line breaks dropped, in one pass, so a long run of spaces costs no more. */
function tidyLines(text: string): string {
  if (!text.includes('\n')) return text
  const lines = text.split('\n')
  return lines
    .map((line, index) => {
      let start = 0
      let end = line.length
      if (index > 0) while (line[start] === ' ') start++
      if (index < lines.length - 1) while (end > start && line[end - 1] === ' ') end--
      return line.slice(start, end)
    })
    .join('\n')
}

/**
 * Text without white space at its ends or around its line breaks; code and math keep theirs
 * inside, and math keeps its ends.
 */
export function trimText(text: ImportedText): ImportedText {
  const runs = text
    .filter((run) => run.text !== '')
    .map((run) => (run.code || run.math ? run : { ...run, text: tidyLines(run.text) }))
  const first = runs[0]
  if (first && !first.math) runs[0] = { ...first, text: first.text.replace(/^\s+/, '') }
  const last = runs.at(-1)
  if (last && !last.math) runs[runs.length - 1] = { ...last, text: last.text.replace(/\s+$/, '') }
  return runs.filter((run) => run.text !== '')
}

/** Text as plain characters, for notes and settings. */
const plain = (text: ImportedText) =>
  text.map((run) => (run.math ? `$${run.text}$` : run.text)).join('')

/** Notes as plain text: paragraphs apart, list items as lines. */
export function notesText(elements: readonly ImportedElement[]): string {
  const lines = (items: ImportedList, depth: number): string[] =>
    items.items.flatMap((item) => [
      `${'  '.repeat(depth)}- ${plain(item.text)}`,
      ...(item.children ? lines(item.children, depth + 1) : []),
    ])
  return elements
    .map((element) => {
      if (element.kind === 'paragraph' || element.kind === 'heading') return plain(element.text)
      if (element.kind === 'list') return lines(element, 0).join('\n')
      if (element.kind === 'math') return `$$${element.tex}$$`
      if (element.kind === 'code') return element.code
      return ''
    })
    .filter(Boolean)
    .join('\n\n')
}

/** A position and size as percentages of the page (IO-012); undefined without a usable page. */
export function frameOf(
  page: { readonly width: number; readonly height: number } | undefined,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  if (!page || !(page.width > 0 && page.height > 0)) return undefined
  if (![x, y, w, h].every(Number.isFinite)) return undefined
  const frame = { x: (x / page.width) * 100, y: (y / page.height) * 100 }
  return w > 0 && h > 0
    ? { ...frame, w: (w / page.width) * 100, h: (h / page.height) * 100 }
    : frame
}

const MM_PER: Readonly<Record<string, number>> = {
  mm: 1,
  cm: 10,
  in: 25.4,
  pt: 25.4 / 72,
  pc: 25.4 / 6,
  px: 25.4 / 96,
}

/** An ODF length (`12.5cm`) in millimetres; NaN when it is not one. */
export function lengthMm(value: string | undefined): number {
  const match = /^\s*(-?\d*\.?\d+(?:e[+-]?\d+)?)\s*(mm|cm|in|pt|pc|px)\s*$/i.exec(value ?? '')
  const unit = MM_PER[match?.[2]?.toLowerCase() ?? '']
  return match && unit ? Number(match[1]) * unit : Number.NaN
}

/** The placeholder some of a page's elements came from, before its run is known. */
export type PlaceholderHolder = Omit<ImportedPlaceholder, 'start' | 'count'>

/**
 * A page's elements, in groups as read, as runs by the placeholder they came from (IO-021):
 * consecutive groups of one holder, the same object, are one run; groups of none are in no run.
 */
export function placeholderRuns(
  groups: readonly { readonly count: number; readonly holder?: PlaceholderHolder | undefined }[],
): ImportedPlaceholder[] {
  const runs: ImportedPlaceholder[] = []
  let start = 0
  let last: PlaceholderHolder | undefined
  for (const { count, holder } of groups) {
    const run = runs.at(-1)
    if (holder && holder === last && run)
      runs[runs.length - 1] = { ...run, count: run.count + count }
    else if (holder && count > 0) runs.push({ ...holder, start, count })
    last = holder
    start += count
  }
  return runs
}
