/**
 * The parts of a page drawn around its komas: the fixed places frames are written at,
 * the logo (LANG-025), the page's header, body and footer bands with the page number (LANG-002,
 * THM-011, THM-023, THM-024) and the line along the page's edges (PAGE-008).
 */

import { readPageStyle } from '../core/lang/semantics/pages/page-border'
import { attr, type Node, nodes, text } from '../core/lang/tree'
import type { Slide } from '../core/model/deck'
import type { RenderContext } from './context'
import { escapeHtml } from './html'
import { css } from './koma/koma-flow'
import { renderInlines } from './text/text'

/**
 * A framed element is drawn exactly where its frame is, where the canvas's selection
 * and PowerPoint place it: CSS that would move only its drawing (a `transform`, or the `translate`,
 * `rotate` and `scale` properties) is set aside. Its own turn (`r`) is written after these.
 */
export const fixed = (parts: string[]) =>
  escapeHtml(
    [
      'position:absolute',
      'margin:0',
      // Out of any grid the theme lays the page out with (THM-023): its place is the written one.
      'grid-area:auto',
      'transform:none',
      'translate:none',
      'rotate:none',
      'scale:none',
      ...parts,
    ]
      .map((p) => `${p}!important`)
      .join(';'),
  )

/**
 * A frame the theme's layout grid places (THM-023): in its row of the page's body, at its sample's
 * left and width, measured from the page's left edge as every frame is; the body starts at the
 * page's left padding, so that much is taken off. The grid sets its top and height, and the theme
 * its margins. CSS that would move only its drawing is set aside, as for every frame.
 */
export const gridded = ({
  x = 0,
  w,
  h,
}: {
  x?: number | undefined
  w?: number | undefined
  h?: number | undefined
}) =>
  inGrid([
    'top:0',
    `left:calc(${x}px - var(--page-padding-left))`,
    ...(w === undefined ? [] : [`width:${w}px`]),
    // A written height is the frame's own: the theme's cap on its rows does not shorten it.
    ...(h === undefined ? [] : [`height:${h}px`, 'max-height:none']),
  ])

/** A place in the theme's grid: relative to its cell, moved only as its frame is (THM-023). */
const inGrid = (parts: string[]) =>
  escapeHtml(
    [
      'position:relative',
      'justify-self:start',
      'transform:none',
      'translate:none',
      'rotate:none',
      'scale:none',
      ...parts,
    ]
      .map((p) => `${p}!important`)
      .join(';'),
  )

/**
 * The deck's logo where the layout puts it (LANG-025): a part the layout makes, not a koma of the
 * file, so it is drawn outside the page's heading group and nothing selects it.
 */
export function drawLogo(k: Node, cx: RenderContext): string {
  const place = (['x', 'y', 'w', 'h'] as const).map(
    (key, i) => `${['left', 'top', 'width', 'height'][i]}:${css(attr(k, key)) ?? '0'}`,
  )
  return `<div class="slot koma" data-slot="logo" style="${fixed(place)}">${renderInlines(nodes(k), cx)}</div>`
}

/**
 * The footer and the page's footnotes, one under the next in the footer band (THM-024): its left
 * edge and width are the footer frame's, from the page's left edge. Footnotes no footer gathers
 * stand where the default footer frame starts, 5% from the page's left edge, as wide as the band
 * leaves beside the page number.
 */
export function footerGroup(content: string, frame?: { x?: number; w?: number }): string {
  const left = frame ? `${frame.x ?? 0}px` : 'var(--page-width, 1920px) * 0.05'
  const place = [
    `margin-inline-start:calc(${left} - var(--page-padding-left))`,
    ...(frame?.w === undefined ? [] : [`width:${frame.w}px`]),
  ]
  return `<div class="koma-footer-group${frame ? '' : ' koma-footer-notes'}" style="${escapeHtml(place.join(';'))}">${content}</div>`
}

/** The page number, where the page or the deck asks for it (LANG-002), in the theme's footer. */
export function pageCounter(slide: Slide): string {
  const values = slide.values
  const numbered = values?.paginate && !slide.skip && values.pages > 0
  return numbered
    ? `<div class="page-counter"><span class="value" data-value="page">${values.page}</span><span class="value" data-value="pages"> / ${values.pages}</span></div>`
    : ''
}

/**
 * A page's three bands inside its padding (THM-023): the header, the body that holds the layout's
 * frames, the page's flow and every placed element, and the footer that holds the footer group
 * and the page number (THM-024). Empty bands are drawn too, and take no height.
 */
export function pageBands(body: string, group: string, number: string): string {
  const footer = `<div class="koma-page-footer${number ? ' with-counter' : ''}" data-band="footer">${group}${number}</div>`
  return `<div class="koma-page-header" data-band="header"></div><div class="koma-page-body" data-band="body">${body}</div>${footer}`
}

/**
 * The line along the page's edges, drawn inside it on a layer of its own under everything on
 * it, so nothing moves (PAGE-008): the page's own `style:` here, the deck's and layout's CSS
 * select the layer.
 */
export function pageBorder(root: Node | undefined): string {
  const own = root ? readPageStyle(text(root, 'style') ?? '').css : ''
  return `<div class="page-border" aria-hidden="true"${own ? ` style="${escapeHtml(own)}"` : ''}></div>`
}
