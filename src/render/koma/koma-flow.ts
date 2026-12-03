/**
 * How a page's komas lay out what they hold (LANG-008, LANG-023, LANG-033): what is placed freely
 * and what is in a flow, which parents have room of their own, and the context a parent draws its
 * flow in.
 */

import { elementStyleValue, readElementStyle } from '../../core/lang/css/element-style'
import type { StepEffect } from '../../core/lang/semantics/elements/motion'
import { calcGap } from '../../core/lang/semantics/split'
import { attr, type Node, nodes, text, type Value } from '../../core/lang/tree'
import type { RenderContext } from '../context'
import { escapeHtml } from '../html'
import { showsSurface } from '../styles/style-colours'

/**
 * `room`: whether what the komas being drawn sit in has a height of its own (the page's flow, a
 * layout's frame, a split's region, or a koma with `h`), so a figure given no size can take
 * what is left of it.
 */
export type KomaContext = RenderContext & {
  steps?: ReadonlyMap<Node, number>
  entrances?: ReadonlyMap<Node, StepEffect>
  room?: boolean
  /** What the parent lays out in its flow, so a split knows whether it is all there is. */
  flow?: readonly Node[]
  /** Whether what is drawn is a column of a split, whose height its row gives (LANG-023). */
  column?: boolean
  /** Whether the flow drawn is a column's, which its row makes as tall as the tallest one. */
  inColumn?: boolean
  /** Whether the flow drawn is an element's whose height the file writes (`h`). */
  written?: boolean
  /** Whether the flow drawn is a row's that shares its split's height (LANG-033). */
  shared?: boolean
  /** Whether the flow drawn is one whose element writes its own gap (LANG-033). */
  gapFlow?: boolean
  /**
   * Whether the flow drawn is a plain element's in a gap flow whose first block's space above,
   * or last block's space below, is taken away, so the written gap is the space seen (LANG-033).
   */
  trimTop?: boolean
  trimBottom?: boolean
  /** Whether the flow drawn is the page's own, directly under it (LANG-008, LANG-033). */
  pageFlow?: boolean
}

/** A length as CSS, as written: `%` of what holds it, or `px` (LANG-004). */
export function css(v: Value | undefined): string | undefined {
  if (v?.type === 'length') return `${v.n}${v.unit}`
  return undefined
}

/** Whether a koma is placed freely in its parent: it says where, with x or y (LANG-008). */
export const free = (k: Node) =>
  text(k, 'name') === 'line' || attr(k, 'x') !== undefined || attr(k, 'y') !== undefined
export const holdsFree = (k: Node) => nodes(k).some((c) => c.head === 'container' && free(c))
export const isSplit = (n: Node) => n.head === 'container' && text(n, 'role') === 'split'

/**
 * The space an element's `style` `gap` puts between what its flow holds, when it holds no split
 * (LANG-033): the row gap, the first of two values. An element holding a split gives it to the
 * split, between its regions, instead (LANG-023).
 */
export function flowGapOf(k: Node): string | undefined {
  if (nodes(k).some(isSplit)) return undefined
  const written = elementStyleValue(readElementStyle(text(k, 'style') ?? '').css, 'gap')
  if (!written) return undefined
  const first = /[()]/u.test(written) ? written : written.trim().split(/\s+/u)[0]
  return first === undefined ? undefined : calcGap(first)
}

/** The mark and the variable a flow's own gap is drawn with (slide.css). */
export const flowGapMark = (gap: string | undefined) => (gap ? ' data-flow-gap=""' : '')
/** A figure written with neither `w` nor `h`, in the flow: it takes what is left of its parent. */
export const sizeless = (n: Node) =>
  n.head === 'container' &&
  text(n, 'name') === 'figure' &&
  attr(n, 'w') === undefined &&
  attr(n, 'h') === undefined &&
  !free(n)
/** A paragraph that holds pictures and nothing else, as `![…](…)` on its own lines. */
export const picturesOnly = (n: Node) =>
  n.head === 'img' ||
  (n.head === 'p' &&
    n.children.some((c) => typeof c !== 'string' && c.head === 'img') &&
    n.children.every((c) =>
      typeof c === 'string' ? !c.trim() : c.head === 'img' || c.head === 'br',
    ))
/** A run of bare text on a page that is only pictures: drawn as the figure it amounts to. */
export const bareFigure = (n: Node) =>
  n.head === 'container' &&
  n.generated === 'unplaced-text' &&
  nodes(n).length > 0 &&
  nodes(n).every(picturesOnly)
/**
 * What holds a split, or a figure with no size or a paragraph of pictures alone in a parent with
 * room, lays out what it holds one under the next; they share what is left.
 */
export const splitsIn = (k: Node, room = false) =>
  nodes(k).some((n) => isSplit(n) || (room && (sizeless(n) || picturesOnly(n) || bareFigure(n))))
    ? ['koma-splits']
    : []
/**
 * Whether a koma's own height is set: in px, or in % of a parent with room, or by its split. A
 * picture placed with x or y alone keeps its picture's size, as before (LANG-004).
 */
export const roomOf = (k: Node, cx: KomaContext, share: boolean) => {
  if (free(k) && imageOnly(k)) return false
  const h = attr(k, 'h')
  if (h?.type === 'length' && h.n > 0) return h.unit !== '%' || cx.room === true
  return (share || bareFigure(k)) && cx.room === true
}

/** An image or an image-only free frame, excluding slots and mixed authored text. */
export function imageOnly(k: Node): boolean {
  if (k.head === 'img') return true
  if (text(k, 'role') !== undefined) return false
  const children = nodes(k)
  if (children.length !== 1) return false
  const child = children[0]
  return (
    child?.head === 'img' ||
    (child?.head === 'p' &&
      child.children.length === 1 &&
      typeof child.children[0] !== 'string' &&
      child.children[0]?.head === 'img')
  )
}

/**
 * What a koma holds, when it holds one placed freely: in a box the size of its content, so that
 * child's place and size in % are of the parent's content box, inside its padding and border
 * (LANG-004). CSS alone would take them from the padding box.
 */
export function contentBox(inner: string, more: string[]): string {
  const style = ['position:relative', 'height:100%'].join(';')
  const names = ['koma-content', ...more].join(' ')
  return `<div class="${names}" style="${escapeHtml(style)}">${inner}</div>`
}

/** A region's share of its split: its weight, 1 where none or no usable one is written (LANG-023). */
export function weightOf(region: Node): number {
  const w = attr(region, 'weight')
  return w?.type === 'number' && Number.isFinite(w.n) && w.n > 0 ? w.n : 1
}

/** The looks that draw a surface (THM-008), which a callout always has (LANG-028). */
const SURFACE_LOOKS = ['tint', 'fill', 'outline', 'bar', 'card']

/** Whether an element shows a fill, a line or a shadow, by its look or by its own style. */
export const surfaced = (n: Node) =>
  n.head === 'container' &&
  (text(n, 'name') === 'callout' ||
    (text(n, 'class') ?? '').split(/\s+/u).some((c) => SURFACE_LOOKS.includes(c)) ||
    showsSurface(text(n, 'style') ?? ''))

/** Whether the file writes an element's height, `h` in px or %. */
export const writesHeight = (n: Node) => {
  const h = attr(n, 'h')
  return h?.type === 'length' && h.n > 0
}

/** What a parent lays out one under the next: all it holds but what is placed with x or y. */
const flowOf = (ns: readonly Node[]) => ns.filter((n) => !(n.head === 'container' && free(n)))

/** How a parent's own flow meets a written gap (LANG-033). */
export interface FlowEdges {
  /** The parent writes its own gap. */
  gap: boolean
  /** The parent's first block's space above is taken away. */
  top: boolean
  /** The parent's last block's space below is taken away. */
  bottom: boolean
}
export const NO_EDGES: FlowEdges = { gap: false, top: false, bottom: false }

/**
 * The context a parent draws what it holds in: its flow, and, in a column, the one thing the
 * column holds alone (LANG-023).
 */
export function flowContext(
  cx: KomaContext,
  children: readonly Node[],
  column: boolean,
  written = false,
  shared = false,
  edges: FlowEdges = NO_EDGES,
): KomaContext {
  const flow = flowOf(children)
  return {
    ...cx,
    flow,
    column: false,
    inColumn: column,
    written,
    shared,
    gapFlow: edges.gap,
    trimTop: edges.top,
    trimBottom: edges.bottom,
  }
}
