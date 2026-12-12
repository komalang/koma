/**
 * The deck read from Koma text (ADR-0014 step 6, ADR-0015): one slide per page, a box for each
 * slot and free koma written in brackets, notes from page-level triple-quote blocks. Every range is relative to its
 * slide, as in a Markdown deck, so an edit rewrites a box's tag and nothing else (LANG-014),
 * and an unchanged page keeps its content (RND-014).
 */

import { astProjectScan, astScan } from '../lang/ast/scan'
import { deckCssText, readDeckCssIn } from '../lang/css/deck-css'
import { themeDecorationsOf } from '../lang/css/theme-decorations'
import { themeDeclarationLines, themeSlotSamples } from '../lang/css/theme-yaml'
import { lineFeeds } from '../lang/format/line-feeds'
import { unknownTextClasses } from '../lang/format/text-classes'
import { analyzeSource, type SourceAnalysis } from '../lang/parser'
import { yamlBody } from '../lang/parser/yaml-blocks'
import {
  curveProgramOf,
  DEFAULT_HEIGHT_SHARE,
  readKomaCurve,
  sampleCurve,
} from '../lang/semantics/charts/koma-curve'
import { lineLayout, pageIds, readKomaLine } from '../lang/semantics/elements/koma-line'
import { supportsKomaRotation } from '../lang/semantics/elements/koma-rotation'
import { readPageTransition, readStepEffect } from '../lang/semantics/elements/motion'
import { shapeRadiusOf, shapeTypeOf } from '../lang/semantics/elements/shape'
import { stepOf } from '../lang/semantics/elements/step'
import type { KomaTagDeclarations } from '../lang/semantics/koma-tags'
import { placedMemo } from '../lang/semantics/pages/kept-blocks'
import type { CustomKomaLayouts } from '../lang/semantics/pages/koma-layouts'
import { readKomaTheme } from '../lang/semantics/pages/koma-theme'
import { logoOf } from '../lang/semantics/pages/logo'
import { readPageSize, withKind } from '../lang/semantics/pages/page-size'
import { plannedTime, readClock } from '../lang/semantics/pages/talk-time'
import {
  DEFAULT_PAGE_LAYOUT,
  defaultLayoutFor,
  resolvedKomaSlot,
  resolvedPageSlots,
  slotsForPageLayout,
} from '../lang/semantics/slot-placement'
import { projectWritten, readWritten, resolve } from '../lang/text'
import { attr, type Node, nodes, pages, text, type Value, walk, word } from '../lang/tree'
import type { BoxLayout } from './box'
import { connectedEnds, type Rect } from './connect'
import type { Block, Box, Document, Slide, SlideContent } from './deck-types'
import type { DocumentSettings } from './frontmatter'
import { type PageSize, SLIDE_PAGE } from './page'
import { shippedThemeSource } from './themes/official-themes'
import { DEFAULT_THEME, isBuiltInTheme, themeOf } from './themes/theme'

/** Block names as the Markdown deck has them, so what reads `Block.type` works on both. */
const TYPES: Record<string, string> = {
  p: 'Paragraph',
  ul: 'BulletList',
  ol: 'OrderedList',
  quote: 'Blockquote',
  pre: 'FencedCode',
  eq: 'MathBlock',
  table: 'Table',
  hr: 'HorizontalRule',
  img: 'Image',
  container: 'Container',
}
function typeOf(n: Node): string {
  const level = attr(n, 'level')
  if (n.head === 'h') return `ATXHeading${level?.type === 'number' ? level.n : 1}`
  return TYPES[n.head] ?? n.head
}

type Span = { from: number; to: number }
const shift = (r: Span | undefined, by: number) => {
  if (!r) return
  r.from -= by
  r.to -= by
}

/** Makes every range in a page relative to its slide. */
function rebase(page: Node, by: number) {
  // Elements in one group share where it is written: it is shifted once (LANG-027).
  const groups = new Set<object>()
  walk(page, (n) => {
    if (n.src) for (const r of [n.src, n.src.head, n.src.body]) shift(r, by)
    if (n.picture) for (const r of [n.picture, n.picture.head, n.picture.body]) shift(r, by)
    for (const g of [...(n.groups ?? []), ...(n.groupMotions ?? []).map((m) => m.at)]) {
      if (groups.has(g)) continue
      groups.add(g)
      for (const r of [g, g.head, g.body]) shift(r, by)
    }
    if (n.at) for (const r of [n.at, n.at.head, n.at.body]) shift(r, by)
    for (const m of n.memos ?? []) for (const r of [m, m.head, m.body]) shift(r, by)
    return undefined
  })
}

/** A length along one side of the page in logical pixels: `%` of the page, or `px` (LANG-004). */
function px(v: Value | undefined, side: number): number | undefined {
  if (v?.type !== 'length') return undefined
  if (v.unit === '%') return (v.n * side) / 100
  return v.unit === 'px' ? v.n : undefined
}

/**
 * Where a koma sits in logical pixels. Missing x or y is 0, missing w runs to the right edge,
 * missing h is as tall as its content (ADR-0015).
 */
function layoutOf(k: Node, page: PageSize): BoxLayout {
  const x = px(attr(k, 'x'), page.width) ?? 0
  const layout: BoxLayout = {
    x,
    y: px(attr(k, 'y'), page.height) ?? 0,
    w: px(attr(k, 'w'), page.width) ?? page.width - x,
  }
  const turn = attr(k, 'rotate')
  if (turn?.type === 'number' && Number.isFinite(turn.n) && supportsKomaRotation(k))
    layout.r = turn.n
  const h = px(attr(k, 'h'), page.height)
  if (h !== undefined) layout.h = h
  return layout
}

/** Where a node was written; a koma made by the layout spans its children. */
function rangeOf(n: Node): Span | undefined {
  const own = n.src ?? n.at
  if (own) return { from: own.from, to: own.to }
  const inner = nodes(n).flatMap((c) => rangeOf(c) ?? [])
  const first = inner[0]
  const last = inner.at(-1)
  return first && last ? { from: first.from, to: last.to } : undefined
}

const blocksOf = (n: Node): Block[] =>
  nodes(n).flatMap((c) => {
    const r = rangeOf(c)
    return r ? [{ type: typeOf(c), ...r, node: c }] : []
  })

function boxOf(k: Node, page: PageSize): Box | undefined {
  const src = k.src
  if (!src) return undefined
  const id = text(k, 'id')
  const role = text(k, 'role')
  const box: Box = {
    from: src.from,
    to: src.to,
    node: k,
    head: { ...src.head },
    body: { ...src.body },
    blocks: blocksOf(k),
    layout: layoutOf(k, page),
    classes: (text(k, 'class') ?? '').split(/\s+/).filter(Boolean),
    problems: [],
    koma: { tag: text(k, 'name') ?? 'box', form: src.form },
  }
  if (box.koma?.tag === 'line') {
    const read = readKomaLine(k)
    box.problems.push(...read.problems)
    if (!read.problems.length) {
      box.line = read.line
      box.layout = read.layout
    }
  }
  if (box.koma?.tag === 'curve') {
    // A curve without `h` is a quarter as tall as it is wide (LANG-031).
    if (box.layout.h === undefined && box.layout.w !== undefined)
      box.layout.h = box.layout.w * DEFAULT_HEIGHT_SHARE
    const read = readKomaCurve(k)
    const program = curveProgramOf(k)
    box.problems.push(...read.problems)
    if (!read.problems.length && program)
      box.curve = {
        ...read.curve,
        program: program.program,
        runs: sampleCurve(
          program.fn,
          box.layout.w ?? 0,
          box.layout.h ?? 0,
          read.curve.range,
          read.curve.domain,
        ),
      }
  }
  // A chart without `h` is three fifths as tall as it is wide (CHT-001).
  if (box.koma?.tag === 'chart' && box.layout.h === undefined && box.layout.w !== undefined)
    box.layout.h = box.layout.w * 0.6
  const shape = shapeTypeOf(k)
  if (shape) box.shape = shape
  const radius = shapeRadiusOf(k)
  if (radius) box.radius = radius
  if (id !== undefined) box.id = id
  const step = stepOf(k)
  if (step !== undefined) box.step = step
  if (role !== undefined && box.koma) box.koma.role = role
  const resolvedSlot = resolvedKomaSlot(k)
  if (resolvedSlot !== undefined && box.koma) box.koma.slot = resolvedSlot
  return box
}

/** The outline a shape draws, for a line's end placed along one of its sides (LANG-041). */
function outlineOf(box: Box, w: number, h: number): Pick<Rect, 'outline'> {
  if (box.shape === 'ellipse') return { outline: { kind: 'ellipse' } }
  if (box.shape !== 'rect' || !box.radius) return {}
  const shorter = Math.min(w, h)
  const radius = box.radius.unit === '%' ? (box.radius.n / 100) * shorter : box.radius.n
  return { outline: { kind: 'rect', radius: Math.min(radius, shorter / 2) } }
}

/** A page's content: what the page holds in its flow, its bracket komas as boxes, its notes. */
function contentOf(page: Node, source: string, size: PageSize): SlideContent {
  const content: SlideContent = { text: source, root: page, flow: [], boxes: [], notes: [] }
  if (page.memos) content.memos = page.memos.map((memo) => placedMemo(memo, source, size))
  for (const k of nodes(page)) {
    const role = text(k, 'role')
    if (!k.src && role === 'unplaced') continue
    if (role === 'notes' && k.src) {
      content.notes.push({ from: k.src.from, to: k.src.to, body: { ...k.src.body } })
    } else if (!k.src && role === 'flow') content.flow.push(...blocksOf(k))
    else {
      const box = boxOf(k, size)
      if (box) content.boxes.push(box)
    }
  }
  connectLines(page, content.boxes)
  return content
}

/** Decorations already built, by the page size and the text they are written in. */
const decorationContents = new Map<string, SlideContent>()

/**
 * A layout's decorations (THM-016) as a page of their own: read as the theme writes them, at the
 * deck's page size, with no layout, so each is where its `x`, `y`, `w` and `h` put it. The same
 * text at the same size is the same content, so a page is not drawn again for them.
 */
function decorationContent(
  written: string,
  size: PageSize,
  tags: KomaTagDeclarations | undefined,
): SlideContent | undefined {
  const key = `${size.width}x${size.height}\n${JSON.stringify(tags ?? null)}\n${written}`
  const known = decorationContents.get(key)
  if (known) return known
  const read = resolve(readWritten(written), undefined, tags, true)
  const [page] = pages(read.tree)
  if (!page) return undefined
  const from = page.src?.body.from ?? 0
  rebase(page, from)
  const content = contentOf(page, written.slice(from), size)
  if (decorationContents.size > 32) decorationContents.clear()
  decorationContents.set(key, content)
  return content
}

/**
 * Each line connected to boxes placed where it meets them (INS-010). A box with a whole place
 * of its own gives it now; one in a flow is met where it is drawn. A line whose box is not on
 * its page is not drawn.
 */
function connectLines(page: Node, boxes: Box[]) {
  const ids = pageIds(page)
  const placed = new Map<string, Rect>()
  for (const box of boxes) {
    const { x, y, w, h } = box.layout
    if (
      box.id &&
      !box.line &&
      x !== undefined &&
      y !== undefined &&
      w !== undefined &&
      h !== undefined
    )
      placed.set(box.id, { x, y, w, h, ...outlineOf(box, w, h) })
  }
  for (const box of boxes) {
    const line = box.line
    if (!line || (!line.from && !line.to)) continue
    const missing = [line.from, line.to].filter((target) => target && !ids.has(target.id))
    if (missing.length) {
      box.problems.push(...missing.map((target) => `unknown-target #${target?.id}`))
      delete box.line
      continue
    }
    const from = line.from && placed.get(line.from.id)
    const to = line.to && placed.get(line.to.id)
    if ((line.from && !from) || (line.to && !to)) line.drawn = true
    const ends = connectedEnds(line, from, to)
    Object.assign(line, ends)
    box.layout = { ...box.layout, ...lineLayout(ends) }
  }
}

/** The content of each page as it was built, by what it depends on, to reuse it (RND-014). */
const keys = new WeakMap<SlideContent, string>()
/** When each content was built, counted, to take the first of two built from one key. */
const built = new WeakMap<SlideContent, number>()
let contents = 0

/**
 * Which page a content is, across builds: a page built again only because it now starts on
 * another line of the file, as the pages after one added, duplicated or deleted do, is the same
 * page as before (RND-014). Its text and inputs are the same, so it draws the same: a list of
 * pages keeps its row and drawing for it, and its scoped style keeps its name (SRC-004). The
 * identity is a token of its own, so no content is kept alive for it.
 */
const identities = new WeakMap<SlideContent, object>()

/** The page a content is, the same object for a page that only moved in the file since. */
export function pageIdentity(content: SlideContent): object {
  let identity = identities.get(content)
  if (!identity) {
    identity = {}
    identities.set(content, identity)
  }
  return identity
}

/** A content's key without the line it starts on: what a moved page shares with itself. */
const withoutLine = (key: string) => key.replace(/^([^\n]*)\n[^\n]*\n/, '$1\n')

/**
 * Gives each content built again in `slides` the identity of a previous content with the same
 * text and inputs, now on another line, that no page kept: in order and one to one, so a copy of
 * a page is a new page and the page it copies keeps its own.
 */
function linkMoved(previous: readonly SlideContent[], slides: readonly Slide[]) {
  const kept = new Set(slides.map((slide) => slide.content))
  // The pages the new deck already has: each page is in a deck once.
  const used = new Set<object>()
  for (const content of kept) {
    const identity = identities.get(content)
    if (identity) used.add(identity)
  }
  const left = new Map<string, SlideContent[]>()
  for (const content of previous) {
    const key = keys.get(content)
    if (key === undefined || kept.has(content)) continue
    const line = withoutLine(key)
    const same = left.get(line)
    if (same) same.push(content)
    else left.set(line, [content])
  }
  if (!left.size) return
  const old = new Set(previous)
  for (const { content } of slides) {
    if (old.has(content) || identities.has(content)) continue
    const key = keys.get(content)
    const same = key === undefined ? undefined : left.get(withoutLine(key))
    while (same?.length) {
      const identity = pageIdentity(same.shift() as SlideContent)
      if (used.has(identity)) continue
      used.add(identity)
      identities.set(content, identity)
      break
    }
  }
}

// No source-string/global LRU: a result lives only while its owning deck/revision is reachable.
const analyses = new WeakMap<Document, SourceAnalysis>()
export const komaAnalysisOf = (deck: Document): SourceAnalysis | undefined => analyses.get(deck)

const shippedCss = new Map<string, string>()
/** A shipped theme's CSS (THM-003), read once; none for a theme koma does not ship. */
function shippedThemeCss(name: string): string | undefined {
  const known = shippedCss.get(name)
  if (known !== undefined) return known
  const source = shippedThemeSource(name)
  if (source === undefined) return undefined
  const css = readKomaTheme(source).css
  shippedCss.set(name, css)
  return css
}

export function buildKomaDeck(
  written: string,
  previous?: Document,
  layouts?: CustomKomaLayouts,
  tags?: KomaTagDeclarations,
  themeDocument = false,
  animationFreeTheme?: string,
  analysis?: SourceAnalysis,
  cssFiles?: ReadonlyMap<string, string>,
  /** Other recent decks whose pages may be reused too, as the one the other asker built. */
  others: readonly Document[] = [],
): Document {
  const source = lineFeeds(written)
  if (analysis && analysis.source !== source) throw Error('Koma analysis belongs to another source')
  // One parse per revision: the deck is computed from the shared concrete syntax tree.
  const analyzed = analysis ?? analyzeSource(source)
  const scanned = astProjectScan(source, analyzed.tree)
  const projected = projectWritten(source, scanned)
  // Samples are judged as written, before resolution gives them a place in the layout.
  const sizeSetting = projected.settings.size
  const samples = themeDocument
    ? themeSlotSamples(
        source,
        projected.tree,
        (sizeSetting !== undefined && readPageSize(sizeSetting)) || SLIDE_PAGE,
        tags,
      ).findings
    : []
  // The projection is this build's own and is resolved once.
  const read = resolve(projected, layouts, tags, true)
  const { tree, settings } = read
  const declarationLines = themeDocument
    ? themeDeclarationLines(astScan(source, analyzed.tree).lines)
    : new Set<number>()
  const findings = read.findings.filter(
    (finding) =>
      !(
        declarationLines.has(finding.line ?? -1) &&
        (finding.code === 'unknown-setting' || finding.code === 'bad-setting-line')
      ),
  )
  const layoutKey = JSON.stringify([layouts ?? null, tags ?? null])
  // The deck's CSS (LANG-002): its `css:` pieces in written order, a file's text as it was read.
  const deckCss = readDeckCssIn(source, yamlBody(scanned.documentSettings))
  const sheet = deckCssText(deckCss, cssFiles)
  // A host that reads no files (cssFiles unset) draws without them and says nothing.
  for (const file of cssFiles ? sheet.missing : [])
    findings.push({
      level: 'error',
      code: 'css-file-unavailable',
      ...(deckCss.line === undefined ? {} : { line: deckCss.line }),
      detail: file.path,
    })
  // Unknown text classes (LANG-011), only when theme CSS and any `css:` files are loaded here.
  const themeCss = themeDocument ? '' : shippedThemeCss(settings.theme?.trim() || DEFAULT_THEME)
  const hasCssFiles = deckCss.pieces.some((piece) => piece.kind === 'file')
  if (themeCss !== undefined && (!hasCssFiles || cssFiles !== undefined))
    findings.push(...unknownTextClasses(tree, source, [themeCss, sheet.css]))
  // The deck's kind is its own setting, never read from its size (PAGE-003).
  const size = withKind(
    (settings.size !== undefined && readPageSize(settings.size)) || SLIDE_PAGE,
    settings.type,
  )
  const kindLayout = defaultLayoutFor(size.kind)
  // A theme document shows which samples define no frame, where they are written (THM-011).
  findings.push(...samples)
  // Themes that animate need a combined theme/document/page resolver. A checked
  // theme with no animation declarations cannot contend for local keyframe names.
  const themeName = settings.theme?.trim() ?? ''
  const resolvedFolder = themeOf({ data: {}, problems: [], theme: themeName }).folder
  const keyframesAllowed =
    !themeDocument &&
    (themeName === '' ||
      isBuiltInTheme(themeName) ||
      (animationFreeTheme !== undefined && resolvedFolder === animationFreeTheme))
  // What the theme draws behind the pages of each layout (THM-016). A theme document draws its
  // decorations as its own elements, which it edits.
  const decorations = themeDocument ? {} : themeDecorationsOf(layouts)
  const known = new Map<string, SlideContent>()
  // Content is a result of its key alone, so a page built for any of these decks serves; of two
  // with one key, the one built first is taken, so a page never goes back and forth between
  // them (RND-014).
  const before = [
    ...new Set(
      [previous, ...others].flatMap((deck) => deck?.slides ?? []).map((slide) => slide.content),
    ),
  ]
  for (const content of before) {
    const key = keys.get(content)
    if (key === undefined) continue
    const other = known.get(key)
    if (!other || (built.get(content) ?? 0) < (built.get(other) ?? 0)) known.set(key, content)
  }
  const all = pages(tree)
  // Only shown pages count (SLD-008). An excluded page retains the next ordinal for editing.
  const count = all.filter((page) => text(page, 'skip') !== 'true').length
  let shownBefore = 0
  // A document is numbered unless it says otherwise; slides and posters are not (PAGE-003).
  const paginate = (text(tree, 'paginate') ?? String(size.kind === 'article')) === 'true'
  const slides = all.map((page): Slide => {
    const skip = text(page, 'skip') === 'true'
    const number = shownBefore + 1
    if (!skip) shownBefore += 1
    const src = page.src
    const from = src?.body.from ?? source.length
    const to = Math.max(from, src?.to ?? source.length)
    // Page ranges stop before the newline preceding the next boundary. Keep CRLF together.
    const sourceTo = source[to - 1] === '\r' && source[to] === '\n' ? to - 1 : to
    const sourceRange = src && { from: src.from, to: sourceTo }
    const settingsFrom = src && src.body.from > src.head.to + 1 ? src.from : undefined
    // Everything the page holds before its body (its boundary and its settings) is part of it.
    const head = src ? source.slice(src.from, from) : ''
    const body = source.slice(from, to)
    // What the page is built from: its own text, and what the deck's settings give it.
    const css = {
      document: sheet.css,
      page: text(page, 'css') ?? '',
      keyframesAllowed,
      // A theme document's CSS is the theme's: drawn in the theme layer, as wherever it is used.
      ...(themeDocument ? { themeLayer: true } : {}),
    }
    // The deck's functions draw its curves (LANG-031).
    const given = JSON.stringify([
      text(page, 'layout'),
      logoOf(tree, page) ?? null,
      css,
      layoutKey,
      text(tree, 'functions') ?? null,
    ])
    // Nodes keep the line they were written on in the file, so a page that moved is built again.
    const key = `${size.width}x${size.height}x${size.kind}\n${page.line ?? ''}\n${given}\n${head}\n${body}`
    let content = known.get(key)
    if (!content) {
      rebase(page, from)
      content = contentOf(page, body, size)
      keys.set(content, key)
      built.set(content, ++contents)
    }
    const pageLayout = text(page, 'layout') ?? kindLayout
    const transition =
      size.kind === 'slide'
        ? (readPageTransition(text(page, 'transition')) ?? readPageTransition(settings.transition))
        : undefined
    const stepEffect =
      size.kind === 'slide'
        ? (readStepEffect(text(page, 'step-effect')) ?? readStepEffect(settings['step-effect']))
        : undefined
    const decorated = Object.hasOwn(decorations, pageLayout)
      ? decorationContent(decorations[pageLayout] as string, size, tags)
      : undefined
    return {
      from,
      to,
      ...(sourceRange ? { source: sourceRange } : {}),
      ...(settingsFrom === undefined ? {} : { settingsFrom }),
      content,
      ...(css.document || css.page ? { css } : {}),
      pageLayout,
      ...(decorated ? { decorations: decorated } : {}),
      komaSlots: resolvedPageSlots(page) ?? slotsForPageLayout(text(page, 'layout') ?? kindLayout),
      ...(skip ? { skip: true } : {}),
      ...plannedTime(page),
      ...(transition === undefined ? {} : { transition }),
      ...(stepEffect === undefined ? {} : { stepEffect }),
      // A page's own language, else the deck's (LANG-020).
      lang: text(page, 'lang') ?? settings.lang ?? 'ja',
      ...(text(page, 'lang') === undefined && settings.lang === undefined
        ? { langDefault: true as const }
        : {}),
      values: {
        page: number,
        pages: count,
        paginate: (text(page, 'paginate') ?? (paginate ? 'true' : 'false')) === 'true',
      },
    }
  })
  linkMoved(before, slides)
  if (!slides.length) {
    const blank = emptySlide(source.length, kindLayout)
    if (sheet.css) blank.css = { document: sheet.css, page: '', keyframesAllowed }
    slides.push(blank)
  }
  const frontmatter: DocumentSettings = { data: { ...settings }, problems: [] }
  if (settings.title !== undefined) frontmatter.title = settings.title
  if (settings.theme !== undefined) frontmatter.theme = settings.theme
  if (settings.size !== undefined) frontmatter.size = settings.size
  const { theme, folder } = themeOf(frontmatter)
  const deck: Document = {
    findings,
    frontmatter,
    page: size,
    theme,
    slides,
  }
  if (folder !== undefined) deck.themeFolder = folder
  const total =
    settings['total-duration'] === undefined ? undefined : readClock(settings['total-duration'])
  if (total !== undefined) deck.timeTotal = total
  if (analysis) analyses.set(deck, analysis)
  return deck
}

/** A file with settings and no page yet still shows one, empty. */
function emptySlide(at: number, layout = DEFAULT_PAGE_LAYOUT): Slide {
  const root: Node = {
    head: 'container',
    attrs: [
      ['role', word('page')],
      ['layout', word(layout)],
    ],
    children: [],
  }
  return {
    from: at,
    to: at,
    pageLayout: layout,
    komaSlots: slotsForPageLayout(layout),
    content: { text: '', root, flow: [], boxes: [], notes: [] },
  }
}
