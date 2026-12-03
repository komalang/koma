/**
 * A page of Koma text to HTML (LANG-008, LANG-009, ADR-0015). Each koma is drawn where the file
 * places it, in the order it is written, which is also how they stack. Its place is written on
 * the element and marked important, so a theme sets its look and never its place (LANG-009).
 *
 * Each source koma has one stable div shell carrying identity, geometry and theme selectors.
 * Its resolved role supplies an inner semantic element (LANG-017). Complex titles retain
 * their entire flow content; local Markdown headings remain divs.
 */

import { readElementStyle } from '../core/lang/css/element-style'
import { supportsKomaRotation } from '../core/lang/semantics/elements/koma-rotation'
import { headingContent } from '../core/lang/semantics/heading-content'
import {
  resolvedGridFrame,
  resolvedGridHeight,
  resolvedGrowingFrame,
  resolvedKomaSlot,
} from '../core/lang/semantics/slot-placement'
import { type Node, nodes, text } from '../core/lang/tree'
import type { Block, Box, Slide } from '../core/model/deck'
import { type PartRole, resolvePage } from '../core/model/koma-meaning'
import { renderLine } from './box'
import { renderChart } from './chart/chart'
import type { RenderContext } from './context'
import { renderCurve } from './diagram/curve'
import { escapeHtml, rangeAttributes } from './html'
import {
  drawBlockPieces,
  drawBlocks,
  drawLineLabel,
  drawNode,
  drawnElsewhere,
  shownElements,
} from './koma/koma-content'
import { figureContent } from './koma/koma-figure'
import {
  contentBox,
  flowGapMark,
  flowGapOf,
  free,
  holdsFree,
  imageOnly,
  type KomaContext,
  NO_EDGES,
  splitsIn,
  writesHeight,
} from './koma/koma-flow'
import { lineLookOf } from './koma/koma-line-look'
import { classes, markerCss, markerOf, marks, ownColours, rangeOf } from './koma/koma-marks'
import { tableContent } from './koma/koma-table'
import {
  drawLogo,
  fixed,
  footerGroup,
  gridded,
  pageBands,
  pageBorder,
  pageCounter,
} from './page-parts'
import { shapeOutlineCss } from './shape-text'
import { renderInlines } from './text/text'

export { imageOnly } from './koma/koma-flow'
export { writtenPaddingStart } from './koma/koma-marks'

/** The inner semantic element of a phrasing role (LANG-017); its outer shell stays a div. */
const ELEMENTS: Partial<Record<PartRole, string>> = {
  title: 'h2',
  label: 'p',
  footer: 'p',
  subtitle: 'p',
  authors: 'p',
  affiliations: 'p',
  date: 'p',
}

/** Whether a koma holds only lines of text, which a heading or a paragraph can hold. */
const inline = (blocks: readonly Block[]) =>
  blocks.length > 0 && blocks.every(({ node }) => ['p', 'h', 'img'].includes(node.head))

/**
 * A koma's text as one heading or paragraph: each of its blocks a span that keeps its range, a
 * line break between them.
 */
const phrasing = (blocks: readonly Block[], cx: RenderContext) =>
  blocks
    .map(({ node, from, to }, index) => {
      const words = node.head === 'img' ? [node] : node.children
      // The text's first and last brackets are the edges of the one paragraph it is (THM-020).
      const edges = { start: index === 0, end: index === blocks.length - 1 }
      return `<span${rangeAttributes(from, to, cx)}>${renderInlines(words, cx, edges)}</span>`
    })
    .join('<br>')

/** Whether a role's entire content fits one semantic heading or paragraph. */
const asPart = (box: Box, part: PartRole | undefined) =>
  part !== undefined &&
  ELEMENTS[part] !== undefined &&
  inline(box.blocks) &&
  (part !== 'title' || headingContent(box.blocks.map(({ node }) => node)))

function drawBox(
  box: Box,
  cx: RenderContext,
  part?: PartRole,
  layout?: string,
  inFlow = false,
  grid = false,
): string {
  const line = box.koma?.tag === 'line'
  if ((line && !box.line) || (box.koma?.tag === 'curve' && !box.curve))
    return `<div class="box koma box-invalid"${marks(box.node, cx)}${rangeAttributes(box.from, box.to, cx)} title="${escapeHtml(box.problems.join(', '))}">${line ? '' : drawBlocks(box.blocks, cx)}</div>`
  const { x = 0, y = 0, w, h, r } = box.layout
  const place = inFlow ? ['position:relative', 'left:0', 'top:0'] : [`left:${x}px`, `top:${y}px`]
  if (w !== undefined) place.push(`width:${w}px`)
  if (h !== undefined) place.push(`height:${h}px`)
  if (r) place.push(`transform:rotate(${r}deg)`)
  const range = rangeOf(box.node, box.from, box.to, cx)
  const own = asPart(box, part) ? ELEMENTS[part as PartRole] : undefined
  // A page's koma has room when the layout or the file gives its height; a picture placed with
  // x or y alone keeps its picture's size.
  const room = h !== undefined && !(free(box.node) && imageOnly(box.node))
  const pixels: KomaContext = {
    ...cx,
    room,
    headingScope: 'koma',
  }
  const captioned = ['figure', 'table'].includes(text(box.node, 'name') ?? '')
  const pieces =
    own || line
      ? undefined
      : drawBlockPieces(
          box.blocks,
          captioned ? { ...pixels, room: false } : pixels,
          !resolvedKomaSlot(box.node) && writesHeight(box.node),
          { ...NO_EDGES, gap: flowGapOf(box.node) !== undefined },
        )
  const drawn = line
    ? ''
    : pieces
      ? [...pieces.values()].join('')
      : `<${own} data-koma-semantic${rangeAttributes(box.blocks[0]?.from ?? box.from, box.blocks.at(-1)?.to ?? box.to, cx)}>${phrasing(box.blocks, pixels)}</${own}>`
  // Semantic roots hold phrasing only. Existing free children still use their content box
  // as the containing block (LANG-004), without adding another selectable owner.
  const wraps = !own && holdsFree(box.node)
  const inner =
    text(box.node, 'name') === 'chart'
      ? renderChart(box.node, cx, box.layout)
      : text(box.node, 'name') === 'figure'
        ? figureContent(
            box.node,
            drawn,
            pixels,
            shownElements(
              box.blocks.map((b) => b.node),
              pieces,
            ),
          )
        : text(box.node, 'name') === 'table'
          ? tableContent(box.node, drawn, pieces ?? new Map(), pixels)
          : wraps
            ? contentBox(drawn, splitsIn(box.node, room))
            : drawn
  const more = [
    ...(wraps || own ? [] : splitsIn(box.node, room)),
    ...(imageOnly(box.node) ? ['koma-image'] : []),
  ]
  // A part of the header says the page's layout, which sets its size: a cover's title is larger.
  const laid = part && layout ? ` data-layout="${escapeHtml(layout)}"` : ''
  // A figure's line frames its picture, not its caption (LANG-004): figureContent draws it.
  const appearanceCss = readElementStyle(
    text(box.node, 'style') ?? '',
    drawnElsewhere(box.node),
  ).css
  const marker = markerOf(box.node)
  const flowGap = flowGapOf(box.node)
  const appearance = [
    appearanceCss,
    shapeOutlineCss(box.node),
    flowGap ? `--koma-own-gap:${flowGap}` : '',
    ownColours(box.node),
    marker === undefined ? '' : markerCss(box.node, marker),
  ]
    .filter(Boolean)
    .map((css) => `;${escapeHtml(css)}`)
    .join('')
  const placed = grid
    ? gridded({
        x: box.layout.x,
        w: box.layout.w,
        h: resolvedGridHeight(box.node) ? box.layout.h : undefined,
      })
    : fixed(place)
  const inGrid = grid ? ' data-grid-frame' : ''
  const open = `<div class="${classes(box.node, 'box', ...more)}"${marks(box.node, { ...cx, room })}${!supportsKomaRotation(box.node) ? ' data-rotation-blocked' : ''}${laid}${inGrid}${range}${flowGapMark(flowGap)} style="${placed}${appearance}">`
  if (box.line)
    return renderLine(
      box,
      open,
      lineLookOf(box.node, box.line, appearanceCss),
      drawLineLabel(box.node, pixels),
    )
  if (box.curve)
    return renderCurve(box.curve, box.layout, open, lineLookOf(box.node, box.curve, appearanceCss))
  return `${open}${inner}</div>`
}

/**
 * What the page holds without x or y (LANG-008): the page's flow, which fills the body band from
 * its top to the footer's top (THM-023) and adds nothing to the height of the body's rows. A part
 * of no source, so nothing selects it; what it holds is selected and edited as itself.
 */
function drawPageFlow(k: Node, blocks: readonly Block[], cx: RenderContext): string {
  const names = ['flow', 'koma-page-flow', ...splitsIn(k, true)].join(' ')
  const inside: KomaContext = { ...cx, room: true, pageFlow: true, headingScope: 'koma' }
  return `<div class="${names}" data-page-flow>${drawBlocks(blocks, inside)}</div>`
}

/**
 * A page's references in the place the layout gives them (LANG-024): its footnotes, each a note
 * as written, gathered there.
 */
function drawFootnotes(k: Node, cx: RenderContext): string {
  const notes = nodes(k)
    .map((fn) => drawNode(fn, cx, fn.at ? rangeAttributes(fn.at.from, fn.at.to, cx) : ''))
    .join('')
  return `<div class="flow slot koma" data-slot="references">${notes}</div>`
}

/** The inside of a page's section. */
export function renderKomaPage(
  slide: Slide,
  options: Pick<RenderContext, 'base' | 'images' | 'tables' | 'mathRenderer' | 'ranges'>,
): string {
  const { content } = slide
  const footnoteLabels = new Map<string, string>()
  for (const references of nodes(content.root).filter((k) => text(k, 'role') === 'references'))
    for (const fn of nodes(references)) {
      const label = text(fn, 'label') ?? ''
      if (!footnoteLabels.has(label)) footnoteLabels.set(label, label)
    }
  const { order, parts, steps, entrances } = resolvePage(content.root, slide.stepEffect)
  const cx: KomaContext = {
    mathRenderer: options.mathRenderer,
    ...(options.ranges === false ? { ranges: false } : {}),
    steps,
    entrances,
    text: content.text,
    base: options.base,
    images: options.images,
    tables: options.tables,
    headingScope: 'koma',
    footnoteLabels,
    // A footnote's mark is drawn as one where the page has its note (LANG-024).
    footnotes: new Set(
      nodes(content.root)
        .filter((k) => text(k, 'role') === 'references')
        .flatMap((k) => nodes(k).map((fn) => text(fn, 'label') ?? '')),
    ),
  }
  const boxOf = (k: Node) => content.boxes.find((b) => b.node === k)
  // Repeated authored footers remain separate source elements; only the first gathers notes.
  const footerNode = order.find(
    (k) => k.src && text(k, 'name') === 'footer' && text(k, 'role') === 'footer',
  )
  // The footer band holds the footer, unless the document places it or sets its height (THM-024).
  const footerBox = footerNode && resolvedGrowingFrame(footerNode) ? boxOf(footerNode) : undefined
  const references = order
    .filter((k) => !k.src && text(k, 'role') === 'references')
    .map((k) => drawFootnotes(k, cx))
    .join('')
  const draw = (k: Node) => {
    if (!k.src && text(k, 'role') === 'unplaced') return ''
    const box = boxOf(k)
    if (box && box === footerBox) return ''
    if (box) return drawBox(box, cx, parts.get(k), slide.pageLayout, false, resolvedGridFrame(k))
    if (!k.src && text(k, 'role') === 'flow') return drawPageFlow(k, content.flow, cx)
    // The page's references stand in the footer band with the footer (THM-024).
    if (!k.src && text(k, 'role') === 'references') return ''
    if (!k.src && text(k, 'role') === 'logo') return drawLogo(k, cx)
    return ''
  }
  const body = order.map(draw).join('')
  // The footer, then the page's footnotes, one under the next; the page number on the last line.
  const group = footerBox
    ? footerGroup(
        `${drawBox(footerBox, cx, footerNode && parts.get(footerNode), slide.pageLayout, true)}${references}`,
        footerBox.layout,
      )
    : references
      ? footerGroup(references)
      : ''
  return (
    renderDecorations(slide, options) +
    pageBorder(content.root) +
    pageBands(body, group, pageCounter(slide))
  )
}

/**
 * What the page's theme draws behind every page of its layout (THM-016), on an inert layer of its
 * own under the line along the page's edges and everything the page holds. They are the theme's,
 * not the page's: drawn without the ranges that let a koma be found, selected or moved.
 */
function renderDecorations(
  slide: Slide,
  options: Pick<RenderContext, 'base' | 'images' | 'tables' | 'mathRenderer'>,
): string {
  const content = slide.decorations
  if (!content) return ''
  const drawn = renderKomaPage(
    { from: 0, to: content.text.length, content, pageLayout: slide.pageLayout ?? '' },
    { ...options, ranges: false },
  ).replace(/^<div class="page-border"[^>]*><\/div>/, '')
  // The decorations stand in bands of their own, so what they hold without x or y flows as the
  // page's does.
  return `<div class="page-decorations" aria-hidden="true" inert>${drawn}</div>`
}
