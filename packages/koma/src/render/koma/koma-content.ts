/**
 * The flow content of a page's komas (LANG-008, LANG-023): nested komas, splits and blocks,
 * each drawn in the order it is written with its source range.
 */

import {
  DRAWN_ELSEWHERE,
  FIGURE_DRAWN_ELSEWHERE,
  readElementStyle,
} from '../../core/lang/css/element-style'
import { readKomaLine } from '../../core/lang/semantics/elements/koma-line'
import { shapeTypeOf } from '../../core/lang/semantics/elements/shape'
import { attr, type Node, nodes, text } from '../../core/lang/tree'
import type { Block } from '../../core/model/deck'
import { renderLine } from '../box'
import { renderChart } from '../chart/chart'
import { renderCurve } from '../diagram/curve'
import { edgesOf, trimMark } from '../diagram/flow-edges'
import { escapeHtml, rangeAttributes } from '../html'
import { fixed } from '../page-parts'
import { SHAPE_CORNER, shapeOutlineCss } from '../shape-text'
import { renderBlockNode, renderInlines, stepMarks } from '../text/text'
import { type FigureShown, figureContent } from './koma-figure'
import {
  contentBox,
  css,
  type FlowEdges,
  flowContext,
  flowGapMark,
  flowGapOf,
  free,
  holdsFree,
  imageOnly,
  isSplit,
  type KomaContext,
  NO_EDGES,
  picturesOnly,
  roomOf,
  splitsIn,
  weightOf,
  writesHeight,
} from './koma-flow'
import { lineLookOf, nestedCurve } from './koma-line-look'
import { classes, markerCss, markerOf, marks, ownColours, rangeOf } from './koma-marks'
import { tableContent } from './koma-table'

/**
 * A split (LANG-023): its regions side by side (`col`) or one under the next (`row`), each its
 * weight's share of the split's length once the gaps are taken; what a region holds never
 * changes it. In a flow, a split is as tall as what it holds, the tallest column's content for
 * columns, and what follows comes right below; rows alone in a parent with a height of its own
 * share that height. A split any of whose regions is written `ruled` draws a rule in the middle of
 * each gap, as long as the split.
 */
function drawSplit(split: Node, cx: KomaContext): string {
  const axis = text(split, 'axis') === 'y' ? 'y' : 'x'
  const alone = cx.flow?.length === 1 && cx.flow[0] === split
  const sole = axis === 'y' && alone
  // Rows alone in a column share the height its row gives it, the tallest column's content.
  // Columns fill what is left of an element whose height the file writes, of a row sharing its
  // split's height, and of the page's own flow when they are all it holds, whatever the columns
  // hold (LANG-033, LANG-039).
  const fill =
    (sole && (cx.room === true || cx.inColumn === true)) ||
    (axis === 'x' &&
      cx.room === true &&
      (cx.written === true || cx.shared === true || (cx.pageFlow === true && alone)))
  const regionsCx: KomaContext = { ...cx, room: fill, column: axis === 'x' }
  const gap = text(split, 'gap')
  // The gap is also the split's own variable, so the rules a ruled split draws sit in its middle.
  const style = gap ? ` style="${escapeHtml(`gap:${gap};--koma-split-gap:${gap}`)}"` : ''
  // Each region's whole box, padding and frame with it, is its share of what the gaps leave, so
  // the shares are exact and always fill the split, however small the weights or decorated the
  // regions; growing from nothing would add each one's padding and frame to its share.
  const regions = nodes(split)
  // A rule between each pair of regions when any of them is written `ruled` (LANG-023).
  const ruled = regions.some((region) =>
    (text(region, 'class') ?? '').split(/\s+/u).includes('ruled'),
  )
  const total = regions.reduce((sum, region) => sum + weightOf(region), 0)
  const left = `(100% - ${regions.length - 1} * ${gap ?? 'var(--koma-gap)'})`
  return `<div class="koma-split" data-axis="${axis}"${fill ? ` data-fill="${cx.room === true ? 'room' : 'column'}"` : ''}${ruled ? ' data-ruled' : ''}${style}>${regions
    .map((region) => {
      const at = region.src ?? region.at
      const range = at ? rangeAttributes(at.from, at.to, cx) : ''
      const share = `flex:0 0 calc(${left} * ${weightOf(region) / total})`
      return nested(region, regionsCx, range, [share])
    })
    .join('')}</div>`
}

/**
 * What an element's `style` gives that is drawn elsewhere than on it: a figure's line frames its
 * picture (LANG-004), and a shape's corners are its `radius` alone (LANG-041).
 */
const SHAPE_DRAWN_ELSEWHERE: ReadonlySet<string> = new Set([...DRAWN_ELSEWHERE, SHAPE_CORNER])
export function drawnElsewhere(k: Node): ReadonlySet<string> {
  if (text(k, 'name') === 'figure') return FIGURE_DRAWN_ELSEWHERE
  return shapeTypeOf(k) ? SHAPE_DRAWN_ELSEWHERE : DRAWN_ELSEWHERE
}

/**
 * A line's label HTML (INS-017): only paragraph children (`p`) are drawn; footnote definitions
 * have already been gathered into page references, and non-paragraph children are skipped
 * (reported as `line-label-content`).
 */
export function drawLineLabel(k: Node, cx: KomaContext): string {
  const paragraphs = nodes(k).filter((child) => child.head === 'p')
  if (!paragraphs.length) return ''
  return paragraphs
    .map((p) => drawNode(p, cx, p.at ? rangeOf(p, p.at.from, p.at.to, cx) : ''))
    .join('')
}

/**
 * A koma inside another: in its flow, a row or a stack of what it holds (LANG-008, LANG-010);
 * or, written with x or y, placed in % of its parent's content box or in px, marked important as
 * a page's komas are, so a theme never moves it (LANG-009).
 */
function nested(k: Node, cx: KomaContext, range: string, share: string[] = []): string {
  const room = roomOf(k, cx, share.length > 0)
  const pixels: KomaContext = {
    ...cx,
    room,
    pageFlow: false,
  }
  if (text(k, 'name') === 'line') {
    const read = readKomaLine(k)
    if (read.problems.length) return `<div class="koma box-invalid"${marks(k, cx)}${range}></div>`
    const { x, y, w, h } = read.layout
    return renderLine(
      read,
      `<div class="${classes(k, 'line')}"${marks(k, cx)}${range} style="${fixed([`left:${x}px`, `top:${y}px`, `width:${w}px`, `height:${h}px`])}">`,
      lineLookOf(k, read.line, readElementStyle(text(k, 'style') ?? '').css),
      drawLineLabel(k, pixels),
    )
  }
  const wraps = holdsFree(k)
  const style = [...share]
  const w = css(attr(k, 'w'))
  const h = css(attr(k, 'h'))
  // A curve with no `h` is a quarter as tall as it is wide (LANG-031).
  if (text(k, 'name') === 'curve' && !h) style.push('aspect-ratio:4')
  // A chart has no size of its own: with no `h`, it is three fifths as tall as it is wide (CHT-001).
  if (text(k, 'name') === 'chart' && !h) style.push('aspect-ratio:5/3')
  if (free(k)) {
    const place = [
      'position:absolute',
      'margin:0',
      `left:${css(attr(k, 'x')) ?? '0'}`,
      `top:${css(attr(k, 'y')) ?? '0'}`,
      ...(w ? [`width:${w}`] : []),
      ...(h ? [`height:${h}`] : []),
    ]
    style.push(...place.map((p) => `${p}!important`))
  } else {
    if (w) style.push(`width:${w}`)
    if (h) style.push(`height:${h}`)
  }
  // A figure's or a table's body is its caption, drawn as written.
  const captioned = ['figure', 'table'].includes(text(k, 'name') ?? '')
  const held = nodes(k).filter((child) => child.generated !== 'figure-image')
  const flowGap = flowGapOf(k)
  const edges = edgesOf(k, cx, flowGap !== undefined)
  const body = flowContext(
    captioned ? { ...pixels, room: false } : pixels,
    held,
    cx.column === true,
    writesHeight(k),
    // A row sharing its split's height holds a height of its own, as `h` gives (LANG-033).
    share.length > 0 && cx.column !== true && cx.room === true,
    edges,
  )
  const pieces = new Map(
    held.map((c) => {
      const at = c.src ?? c.at
      return [c, drawNode(c, body, at ? rangeOf(c, at.from, at.to, cx) : '')] as const
    }),
  )
  const drawn = [...pieces.values()].join('')
  const inner =
    text(k, 'name') === 'chart'
      ? renderChart(k, cx)
      : text(k, 'name') === 'figure'
        ? figureContent(k, drawn, pixels, shownElements(held, pieces))
        : text(k, 'name') === 'table'
          ? tableContent(k, drawn, pieces, pixels)
          : wraps
            ? contentBox(drawn, splitsIn(k, room))
            : drawn
  // A figure's line frames its picture, not its caption (LANG-004): figureContent draws it.
  const elsewhere = drawnElsewhere(k)
  const own = readElementStyle(text(k, 'style') ?? '', elsewhere).css
  if (own) style.push(own)
  const outline = shapeOutlineCss(k)
  if (outline) style.push(outline)
  if (flowGap) style.push(`--koma-own-gap:${flowGap}`)
  const colours = ownColours(k)
  if (colours) style.push(colours)
  const marker = markerOf(k)
  if (marker !== undefined) style.push(markerCss(k, marker))
  const styled = style.length ? ` style="${escapeHtml(style.join(';'))}"` : ''
  const more = [
    ...(wraps ? [] : splitsIn(k, room)),
    ...(free(k) && imageOnly(k) ? ['koma-image'] : []),
  ]
  // Placed with x or y, it is out of its parent's flow, so it is no flow neighbour (LANG-023).
  const placed = free(k) ? ' data-free=""' : ''
  const opened = `<div class="${classes(k, ...more)}"${marks(k, cx)}${range}${placed}${flowGapMark(flowGap)}${trimMark(edges)}${styled}>`
  // A curve inside another element is drawn once its size is known (LANG-031).
  if (text(k, 'name') === 'curve') {
    const curve = nestedCurve(k)
    return curve
      ? renderCurve(curve, {}, opened, lineLookOf(k, curve, own))
      : `<div class="koma box-invalid"${marks(k, cx)}${range}>${drawn}</div>`
  }
  return `${opened}${inner}</div>`
}

/** Child elements a figure draws in its media region besides its first `[image]` (LANG-034). */
const FIGURE_SHOWN: ReadonlySet<string> = new Set(['chart', 'diagram', 'math', 'code'])

const isShownElement = (node: Node) =>
  node.head === 'container' &&
  (FIGURE_SHOWN.has(text(node, 'name') ?? '') || node.writtenAs === 'image')

/**
 * A figure's shown elements (`[image]`, `[chart]`, `[diagram]`, `[math]`, `[code]`), drawn in
 * its media region, and the rest, its caption in written order (LANG-034, CHT-001).
 * Undefined when it holds none of those elements.
 */
export function shownElements(
  held: readonly Node[],
  pieces: ReadonlyMap<Node, string> | undefined,
): FigureShown | undefined {
  if (!pieces || !held.some(isShownElement)) return undefined
  let media = ''
  let caption = ''
  let chart = false
  let count = 0
  for (const child of held) {
    const piece = pieces.get(child) ?? ''
    if (isShownElement(child)) {
      media += piece
      count += 1
      if (text(child, 'name') === 'chart') chart = true
    } else {
      caption += piece
    }
  }
  return { media, caption, chart, count }
}

export function drawNode(n: Node, cx: KomaContext, written: string): string {
  if (isSplit(n)) return drawSplit(n, cx)
  if (n.head === 'container') return nested(n, cx, written)
  // A block a box shows one at a time carries its step (LANG-045).
  const range = written + stepMarks(n, cx)
  // A paragraph of pictures alone, in a parent with room, is drawn as a figure given no size:
  // it takes what is left, its pictures fitted inside at their own proportions (LANG-004), in a
  // column as anywhere (LANG-039).
  if (cx.room && picturesOnly(n)) {
    const pictures =
      n.head === 'img' ? [n] : n.children.filter((c) => typeof c !== 'string' && c.head === 'img')
    return `<p data-picture-rest${range}>${renderInlines(pictures, cx)}</p>`
  }
  // An image on a line of its own is a paragraph holding it, as in Markdown.
  if (n.head === 'img') return `<p${range}>${renderInlines([n], cx)}</p>`
  return renderBlockNode(n, cx, range)
}

/** Flow content retains its source order without inferring a heading from a paragraph. */
export function drawBlocks(blocks: readonly Block[], cx: KomaContext, written = false): string {
  return [...drawBlockPieces(blocks, cx, written).values()].join('')
}

/** Each block drawn, by its node, in order. */
export function drawBlockPieces(
  blocks: readonly Block[],
  cx: KomaContext,
  written = false,
  edges: FlowEdges = NO_EDGES,
): Map<Node, string> {
  const inside = flowContext(
    cx,
    blocks.map(({ node }) => node),
    false,
    written,
    false,
    edges,
  )
  return new Map(
    blocks.map(({ node, from, to }) => [node, drawNode(node, inside, rangeOf(node, from, to, cx))]),
  )
}
