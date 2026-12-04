/**
 * The one writer of imported Koma (IO-012): from an `ImportedDeck`, the formatted `.koma` source
 * and the assets it names, ready to be saved beside it or packed as a `.komadoc` under `assets/`.
 * Every reader shares it, so a format's import differs only in what its reader understands.
 *
 * Where each element goes on its page is a separate step, `SlotInference`: the default leaves
 * every element in the page's flow; slot inference (`slot-planner.ts`, IO-021) is a different
 * function given in `EmitOptions`, which may choose a layout and fill its slots without touching
 * the writer.
 */
import { applyChanges, formatKoma } from '../core/lang/format'
import { assetPaths, usedAssets } from './emit-assets'
import type {
  ImportedColumn,
  ImportedDeck,
  ImportedElement,
  ImportedList,
  ImportedRun,
  ImportedSlide,
  ImportedSlot,
  ImportedText,
  ImportWarning,
} from './ir'
import { importWarning } from './warnings'

/** Where a page's elements go: its layout, the slots it fills, and what flows on the page. */
export interface PagePlan {
  /** The page's `layout:`; none keeps the theme's default. */
  readonly layout?: string
  readonly slots: readonly ImportedSlot[]
  readonly flow: readonly ImportedElement[]
  /** What the inference could not decide, such as a layout it was not sure of (IO-021). */
  readonly warnings?: readonly ImportWarning[]
}

export interface SlotContext {
  /** The 1-based page. */
  readonly page: number
  readonly deck: ImportedDeck
}

export type SlotInference = (slide: ImportedSlide, context: SlotContext) => PagePlan

/**
 * The page as its reader described it: the layout and frames the input named, every other element
 * in the page's flow in reading order. Nothing is guessed.
 */
export const flowOnly: SlotInference = (slide) => ({
  ...(slide.layout ? { layout: slide.layout } : {}),
  slots: slide.slots ?? [],
  flow: slide.elements,
})

export interface EmitOptions {
  readonly inferSlots?: SlotInference
  /** Canonicalize assembled source when the caller supplies a published formatter. */
  readonly formatSource?: ((source: string) => string) | undefined
}

export interface EmittedDocument {
  /** The Koma source. */
  readonly source: string
  /** Each asset the source names, by its path (`assets/…`), as a `.komadoc` stores it. */
  readonly assets: ReadonlyMap<string, Uint8Array>
  /** The reader's warnings, then the emitter's own. */
  readonly warnings: readonly ImportWarning[]
  /**
   * Whether the input's empty first page was left out, so its page N is the source's page N - 1
   * (a warning's `page` counts the input's pages).
   */
  readonly firstPageLeftOut: boolean
}

// Characters that start Koma or Markdown syntax anywhere in a line; Koma escapes each (LANG-011).
const INLINE_SYNTAX = /[\\`*_[\]$<>~=^{}|]/g
// A first character that would make a heading, a list, a comment or a page delimiter; Koma escapes it.
const LINE_MARK = /^([ \t]*)([#+\-;]|\d+(?=\)))/
// A start that would make an ordered list, a definition, a memo or notes, which Koma has no escape
// for (it escapes no `.`, `:` or `"`): a backslash keeps the line text, and shows (IO-012).
const UNESCAPED = /^([ \t]*)(\d+(?=\.(?:[ \t]|$))|(?=:(?:[ \t]|$|::))|(?="""(?:[ \t]|$)))/

const escapeInline = (text: string) => text.replace(INLINE_SYNTAX, '\\$&')

/**
 * Escapes what each line would start, from line `from` on; `gaps` counts the lines Koma cannot
 * escape without showing the backslash.
 */
function escapeLineStarts(source: string, from = 0, gaps?: { count: number }): string {
  return source
    .split('\n')
    .map((line, index) => {
      if (index < from) return line
      const marked = line.replace(LINE_MARK, (_, space: string, mark: string) =>
        /\d/.test(mark) ? `${space}${mark}\\` : `${space}\\${mark}`,
      )
      if (marked !== line || !UNESCAPED.test(line)) return marked
      if (gaps) gaps.count++
      return line.replace(UNESCAPED, (_, space: string, digits: string) => `${space}${digits}\\`)
    })
    .join('\n')
}

/** Plain text as the source of a Koma paragraph that shows these characters. */
export function escapeText(text: string): string {
  return escapeLineStarts(escapeInline(text))
}

const sameMarks = (a: ImportedRun, b: ImportedRun) =>
  !!a.bold === !!b.bold &&
  !!a.italic === !!b.italic &&
  !!a.underline === !!b.underline &&
  !!a.strike === !!b.strike &&
  !!a.code === !!b.code &&
  !!a.math === !!b.math &&
  a.link === b.link

function mergeRuns(text: ImportedText): ImportedRun[] {
  const runs: ImportedRun[] = []
  for (const run of text) {
    if (run.text === '') continue
    const last = runs.at(-1)
    if (last && sameMarks(last, run) && !run.code && !run.math)
      runs[runs.length - 1] = { ...last, text: last.text + run.text }
    else runs.push(run)
  }
  return runs
}

function codeSpan(text: string): string {
  const longest = Math.max(0, ...[...text.matchAll(/`+/g)].map((run) => run[0].length))
  const fence = '`'.repeat(longest + 1)
  const pad = text.startsWith('`') || text.endsWith('`') ? ' ' : ''
  return `${fence}${pad}${text}${pad}${fence}`
}

function writeRun(run: ImportedRun): string {
  if (run.code) return codeSpan(run.text)
  if (run.math) return `$${run.text}$`
  // Delimiters must touch the text they mark, so spaces at either end stay outside.
  const [, before = '', body = '', after = ''] = /^(\s*)([\s\S]*?)(\s*)$/.exec(run.text) ?? []
  let inner = escapeInline(body)
  if (inner) {
    if (run.strike) inner = `~~${inner}~~`
    if (run.underline) inner = `__${inner}__`
    if (run.bold && run.italic) inner = `***${inner}***`
    else if (run.bold) inner = `**${inner}**`
    else if (run.italic) inner = `*${inner}*`
  }
  const text = `${escapeInline(before)}${inner}${escapeInline(after)}`
  if (run.link === undefined) return text
  const target = /[\s()<>]/.test(run.link) ? `<${run.link.replace(/[<>]/g, '\\$&')}>` : run.link
  return `[${text}](${target})`
}

/** Text as Koma inline source; where it stands decides what its line starts need. */
export function writeInline(text: ImportedText): string {
  return mergeRuns(text).map(writeRun).join('')
}

const indent = (source: string, by: string) =>
  source
    .split('\n')
    .map((line) => (line ? `${by}${line}` : line))
    .join('\n')

function writeList(list: ImportedList, context: Context): string {
  return list.items
    .map((item, index) => {
      const marker = list.ordered ? `${index + 1}. ` : '- '
      const pad = ' '.repeat(marker.length)
      const text = escapeLineStarts(writeInline(item.text), 1, context.gaps)
      const [first = '', ...rest] = text.split('\n')
      const lines = [marker + first, ...rest.map((line) => pad + line)]
      if (item.children) lines.push(indent(writeList(item.children, context), pad))
      return lines.join('\n')
    })
    .join('\n')
}

function fence(body: string, mark: '`' | '~' = '`'): string {
  const longest = Math.max(
    0,
    ...[...body.matchAll(/^[ \t]*(`{3,}|~{3,})/gm)].map((m) => m[1]?.length ?? 0),
  )
  return mark.repeat(Math.max(3, longest + 1))
}

const cell = (text: ImportedText) => writeInline(text).replaceAll('\n', ' ').trim()

const pct = (value: number) => `${Number(value.toFixed(2))}%`

interface Context {
  readonly page: number
  readonly assets: ReadonlyMap<string, string>
  readonly warnings: ImportWarning[]
  readonly gaps: { count: number }
}

function writeElement(element: ImportedElement, context: Context): string | undefined {
  switch (element.kind) {
    case 'heading':
      return `${'#'.repeat(element.level)} ${writeInline(element.text).replaceAll('\n', ' ')}`
    case 'paragraph':
      return escapeLineStarts(writeInline(element.text), 0, context.gaps)
    case 'list':
      return writeList(element, context)
    case 'code': {
      const mark = fence(element.code)
      return `${mark}${element.language ?? ''}\n${element.code.replace(/\n$/, '')}\n${mark}`
    }
    case 'math':
      return `$$\n${element.tex.trim()}\n$$`
    case 'table': {
      const width = Math.max(element.header.length, ...element.rows.map((row) => row.length))
      const row = (cells: readonly ImportedText[]) =>
        `| ${Array.from({ length: width }, (_, at) => cell(cells[at] ?? [])).join(' | ')} |`
      return [
        row(element.header),
        `| ${Array.from({ length: width }, () => '---').join(' | ')} |`,
        ...element.rows.map(row),
      ].join('\n')
    }
    case 'image': {
      const path = context.assets.get(element.asset)
      if (path === undefined) {
        context.warnings.push(
          importWarning('asset-missing', { asset: element.asset }, context.page),
        )
        return undefined
      }
      const page = element.page === undefined ? '' : `#page=${element.page}`
      return `![${escapeInline(element.alt).replaceAll('\n', ' ')}](${path}${page})`
    }
    case 'box': {
      const { x, y, w, h } = element.frame
      const attrs = [`x=${pct(x)}`, `y=${pct(y)}`]
      if (w !== undefined) attrs.push(`w=${pct(w)}`)
      if (h !== undefined) attrs.push(`h=${pct(h)}`)
      const body = writeElements(element.elements, context)
      return body
        ? `[box ${attrs.join(' ')}:\n${indent(body, '  ')}\n]`
        : `[box ${attrs.join(' ')}:]`
    }
    case 'columns':
      return element.columns
        .map(({ weight, elements }: ImportedColumn) => {
          const head = weight === undefined || weight === 1 ? 'col' : `col weight=${weight}`
          const body = writeElements(elements, context)
          return body ? `[${head}:\n${indent(body, '  ')}\n]` : `[${head}:]`
        })
        .join('\n')
    case 'koma':
      return element.source
  }
}

function writeElements(elements: readonly ImportedElement[], context: Context): string {
  return elements
    .map((element) => writeElement(element, context))
    .filter((part): part is string => part !== undefined && part !== '')
    .join('\n\n')
}

function writeSlot(name: string, elements: readonly ImportedElement[], context: Context): string {
  const [only] = elements
  if (elements.length === 1 && only?.kind === 'paragraph') {
    const text = escapeLineStarts(writeInline(only.text), 0, context.gaps)
    if (!text.includes('\n')) return `[${name}: ${text}]`
  }
  // One line of raw Koma goes on the slot's line, unless it is an element, which would be text there.
  if (elements.length === 1 && only?.kind === 'koma' && /^[^[\n][^\n]*$/.test(only.source))
    return `[${name}: ${only.source}]`
  const body = writeElements(elements, context)
  return body ? `[${name}:\n${indent(body, '  ')}\n]` : `[${name}:]`
}

/** A YAML scalar for a settings value, quoted unless it reads back as the same plain string. */
function yamlValue(value: string): string {
  const plain =
    /^[\p{L}\p{N}][\p{L}\p{N} ,.()'!?&/-]*$/u.test(value) &&
    !/\s$/.test(value) &&
    !/^[\d.+-]/.test(value) &&
    !/^(?:true|false|yes|no|on|off|null|y|n)$/i.test(value)
  return plain ? value : JSON.stringify(value)
}

/** The page `size` with the same proportions (PAGE-001): a named screen ratio or pixels. */
function sizeOf(ratio: { readonly width: number; readonly height: number }): string | undefined {
  const { width, height } = ratio
  if (!(width > 0 && height > 0 && Number.isFinite(width) && Number.isFinite(height))) return
  const value = width / height
  if (Math.abs(value - 16 / 9) < 1e-3) return '16:9'
  if (Math.abs(value - 4 / 3) < 1e-3) return '4:3'
  return `${Math.round(1080 * value)} x 1080`
}

function writeNotes(notes: string): string {
  const body = notes
    .replace(/\r\n?/g, '\n')
    .trim()
    .split(/\n{2,}/)
    .map(escapeText)
    .join('\n\n')
  return `"""\n${body}\n"""`
}

const planWarnings = (plan: PagePlan) => plan.warnings ?? []

/**
 * Writes a deck as Koma (IO-012). A deck that is one raw Koma block on one page, with nothing
 * else, is written byte for byte; otherwise the source is in the canonical form `koma format`
 * keeps (LANG-019), ending with a newline.
 */
export function emitKoma(deck: ImportedDeck, options: EmitOptions = {}): EmittedDocument {
  const inferSlots = options.inferSlots ?? flowOnly
  const warnings: ImportWarning[] = [...deck.warnings]
  const paths = assetPaths(deck.assets)
  const plans = deck.slides.map((slide, index) => inferSlots(slide, { page: index + 1, deck }))
  warnings.push(...plans.flatMap(planWarnings))

  const { title, author, aspectRatio } = deck.metadata
  const settings: string[] = []
  if (title?.trim()) settings.push(`title: ${yamlValue(title.trim())}`)
  if (aspectRatio) {
    const size = sizeOf(aspectRatio)
    if (size) settings.push(`size: ${size}`)
    else
      warnings.push(
        importWarning('page-size', { width: aspectRatio.width, height: aspectRatio.height }),
      )
  }

  const [first] = plans
  const only = first?.flow[0]
  if (
    settings.length === 0 &&
    !author &&
    plans.length === 1 &&
    first &&
    !first.layout &&
    first.slots.length === 0 &&
    first.flow.length === 1 &&
    only?.kind === 'koma' &&
    !deck.slides[0]?.notes
  )
    return { source: only.source, assets: new Map(), warnings, firstPageLeftOut: false }

  const used = new Set<string>()
  for (const plan of plans) {
    usedAssets(plan.flow, used)
    for (const slot of plan.slots) usedAssets(slot.elements, used)
  }
  const pages = plans.map((plan, index) => {
    const context: Context = { page: index + 1, assets: paths, warnings, gaps: { count: 0 } }
    const parts: string[] = []
    if (plan.layout) parts.push(`---\nlayout: ${yamlValue(plan.layout)}\n---`)
    // Koma has no author setting; the name stays in the source as a comment.
    if (index === 0 && author?.trim()) parts.push(`; author: ${author.trim().replace(/\s+/g, ' ')}`)
    for (const slot of plan.slots) parts.push(writeSlot(slot.name, slot.elements, context))
    const flow = writeElements(plan.flow, context)
    if (flow) parts.push(flow)
    const notes = deck.slides[index]?.notes
    if (notes?.trim()) parts.push(writeNotes(notes))
    if (context.gaps.count > 0)
      warnings.push(importWarning('unescapable-lines', { count: context.gaps.count }, index + 1))
    return parts.join('\n\n')
  })
  const blocks = settings.length ? [`===\n${settings.join('\n')}\n===`] : []
  // An empty page is only its `+++` (LANG-003). Nothing before the first `+++` is no page at
  // all, so an empty first page has no Koma form: it is left out, and said.
  const skipFirst = pages.length > 1 && pages[0] === ''
  if (skipFirst) warnings.push(importWarning('empty-first-page', 1))
  pages.forEach((page, index) => {
    if (index > (skipFirst ? 1 : 0)) blocks.push('+++')
    if (page) blocks.push(page)
  })
  const written = blocks.length ? `${blocks.join('\n\n')}\n` : ''
  // Raw blocks are written as their reader translated them; the formatter puts the whole in
  // the form `koma format` keeps, without changing what it means (LANG-019).
  const source = options.formatSource
    ? options.formatSource(written)
    : applyChanges(written, formatKoma(written).changes)

  const assets = new Map<string, Uint8Array>()
  for (const asset of deck.assets) {
    const path = paths.get(asset.id)
    if (path && used.has(asset.id) && !assets.has(path)) assets.set(path, asset.bytes)
  }
  return { source, assets, warnings, firstPageLeftOut: skipFirst }
}
