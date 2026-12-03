/**
 * What a koma's shell says of it: its classes, the marks themes and the canvas select it by, where
 * it was written, and a callout's marker (LANG-006, LANG-017, LANG-028, THM-008).
 */

import { readElementStyle, writtenPaddingSides } from '../../core/lang/css/element-style'
import { CALLOUT_MARKER, calloutMarkerKind } from '../../core/lang/semantics/elements/marker'
import { shapeTypeOf } from '../../core/lang/semantics/elements/shape'
import { astrayKomaElement, resolvedKomaSlot } from '../../core/lang/semantics/slot-placement'
import { attr, type Node, text } from '../../core/lang/tree'
import type { RenderContext } from '../context'
import { TABLE_FILL } from '../fit/table-fill'
import { escapeHtml, rangeAttributes } from '../html'
import { shapeMarks } from '../shape-text'
import { showsSurface, styleColours } from '../styles/style-colours'
import { bareFigure, type KomaContext, sizeless } from './koma-flow'

/** The colours a style takes from what the element writes itself (THM-008). */
export const ownColours = (k: Node) =>
  styleColours(text(k, 'style') ?? '', (text(k, 'class') ?? '').split(/\s+/u).filter(Boolean))

const writtenClasses = (written: string): string[] => written.split(/\s+/).filter(Boolean)

export const classes = (k: Node, ...more: string[]) =>
  [
    ...more,
    'koma',
    ...(shapeTypeOf(k) ? ['shape', `shape-${shapeTypeOf(k)}`] : []),
    ...(text(k, 'name') === 'line' ? ['line'] : []),
    ...(text(k, 'name') === 'curve' ? ['curve'] : []),
    ...writtenClasses(text(k, 'class') ?? ''),
  ]
    .map(escapeHtml)
    .join(' ')

/**
 * Where a koma was written, for the canvas to select and edit it. An element nothing defines is
 * drawn as a plain box that only the source changes (LANG-006): it is marked instead, so that it
 * is exported as drawn but never selected.
 */
export const rangeOf = (k: Node, from: number, to: number, cx: RenderContext) =>
  k.unknownTag === undefined ? rangeAttributes(from, to, cx) : ' data-unknown-tag'

/** Public tag identity and resolved placement are distinct theme selectors. */
export function marks(k: Node, cx: KomaContext): string {
  // A run of bare text on a page is drawn as the box it is (LANG-008).
  const tag =
    k.src?.kind === 'element'
      ? (text(k, 'name') ?? 'box')
      : k.generated === 'unplaced-text'
        ? 'box'
        : undefined
  const slot = resolvedKomaSlot(k)
  const height = attr(k, 'h')
  const width = attr(k, 'w')
  const id = text(k, 'id')
  const authoredClasses = text(k, 'class')
  const step = cx.steps?.get(k)
  const entrance = cx.entrances?.get(k)
  return [
    tag ? ` data-tag="${escapeHtml(tag)}"` : '',
    tag === 'box' && height?.type === 'length' && height.n > 0 ? ' data-fixed-box-height' : '',
    // A table with a written height fills it (TBL-010, table-fill.ts).
    tag === 'table' && height?.type === 'length' && height.n > 0 ? ` ${TABLE_FILL}` : '',
    tag !== 'figure'
      ? ''
      : height?.type === 'length' && height.n > 0
        ? ' data-figure-fit="contain"'
        : width?.type === 'length' && width.n > 0
          ? ' data-figure-fit="width"'
          : sizeless(k) && cx.room
            ? ' data-figure-fit="contain" data-figure-rest'
            : '',
    // A run of bare pictures on the page is a figure given no size, sharing what is left.
    bareFigure(k) && cx.room ? ' data-figure-rest' : '',
    slot ? ` data-slot="${escapeHtml(slot)}"` : '',
    astrayKomaElement(k) ? ' data-astray' : '',
    id ? ` id="${escapeHtml(id)}"` : '',
    tag && id ? ` data-koma-id="${escapeHtml(id)}"` : '',
    tag && authoredClasses ? ` data-koma-classes="${escapeHtml(authoredClasses)}"` : '',
    step === undefined ? '' : ` data-step="${step}"`,
    entrance === undefined ? '' : ` data-step-effect="${entrance}"`,
    // A callout keeps its marker in a column of its own (LANG-028).
    markerKindAttribute(k),
    // A shape's radius as written and whether its height follows its text (LANG-041).
    shapeMarks(k),
    // Its own fill, line or shadow shows a surface, which takes the theme's room inside (THM-008).
    showsSurface(text(k, 'style') ?? '') ? ' data-surface' : '',
    // Where the groups it is written in start, outermost first, for the canvas (LANG-027).
    cx.ranges !== false && k.groups?.length
      ? ` data-groups="${k.groups.map((g) => g.from).join(' ')}"`
      : '',
  ].join('')
}

/**
 * A callout's marker (LANG-028): the emoji or symbol written in `marker=`, or 💡 when none is
 * written, the value is one it cannot take, or it is a text (said with `text-marker`). Only a
 * callout has a marker: on any other element `marker=` is kept and draws nothing. Every marker is
 * one symbol, so every column is as wide and callouts written one after another line up.
 */
export function markerOf(k: Node): string | undefined {
  if (text(k, 'name') !== 'callout') return undefined
  const written = text(k, 'marker')
  const kind = written === undefined ? 'symbol' : calloutMarkerKind(written)
  // `marker=none` draws no marker and leaves no column (LANG-028).
  if (kind === 'none') return undefined
  return written !== undefined && kind === 'symbol' ? written.trim() : CALLOUT_MARKER
}

const markerKindAttribute = (k: Node) => (markerOf(k) === undefined ? '' : ' data-marker="symbol"')

/**
 * The marker as the custom property its CSS draws, so HTML, PDF and PowerPoint read one value.
 */
export function markerCss(k: Node, marker: string): string {
  const shown = [...marker].map((c) => (c === '"' || c === '\\' ? `\\${c}` : c)).join('')
  // A padding written on the callout replaces the theme's, but the marker's column stays inside
  // it: the start side is the written padding and then the column (LANG-028).
  const start = writtenPaddingStart(readElementStyle(text(k, 'style') ?? '').css)
  // A bare 0 is no length inside calc(), so it is written as 0px there.
  const length = start === undefined || !/^[+-]?0*\.?0+$/.test(start) ? start : '0px'
  const column =
    length === undefined ? '' : `;padding-inline-start:calc(${length} + var(--koma-marker-column))`
  return `--koma-marker:"${shown}"${column}`
}

/**
 * The left padding an element's own style writes, from its `padding` or its `padding-left`,
 * whichever CSS takes (FP-017, LANG-004); undefined when it writes none on that side.
 */
export function writtenPaddingStart(own: string): string | undefined {
  return writtenPaddingSides(own)?.[3]
}
