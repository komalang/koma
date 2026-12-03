/** A figure's picture and caption (LANG-004), cropped or framed as the file writes. */

import { PICTURE_FRAME, readElementStyle } from '../../core/lang/css/element-style'
import { type Crop, readCrop, uncut, writeCrop } from '../../core/lang/semantics/elements/crop'
import { type Node, nodes, text } from '../../core/lang/tree'
import type { RenderContext } from '../context'
import { escapeHtml } from '../html'
import { frameRoom } from '../picture-frame'
import { renderInlines } from '../text/text'

/** The custom properties a cropped picture's frame is drawn with (slide.css, crop.ts). */
function cropStyle(crop: Crop): string {
  const keep = (n: number) => String(Math.round(n * 1e6) / 1e6)
  return [
    `--crop-top: ${keep(crop.top)}`,
    `--crop-right: ${keep(crop.right)}`,
    `--crop-bottom: ${keep(crop.bottom)}`,
    `--crop-left: ${keep(crop.left)}`,
  ].join('; ')
}

/**
 * A cropped picture (LANG-004, 7m): a stand-in as large as the part shown takes the picture's
 * place, so the figure sizes it as it sizes a picture, and the part shown is drawn over it, as
 * large as fits, in a frame that cuts off the rest. Until the picture's own size is known, the
 * stand-in has the proportions the shares alone give (crop.ts sets its size when it loads).
 */
function croppedMedia(crop: Crop, drawn: string, frame: string): string {
  const across = Math.max(1, Math.round((1 - crop.left - crop.right) * 1000))
  const down = Math.max(1, Math.round((1 - crop.top - crop.bottom) * 1000))
  // A framed picture's line goes round the part shown, which is drawn smaller by the room the
  // line takes, so the picture and its line stay inside the picture's area (LANG-004).
  const room = frame ? frameRoom(frame) : undefined
  const framed = room
    ? `; ${frame}; --crop-frame-across: ${room.across}; --crop-frame-down: ${room.down}`
    : ''
  return (
    `<canvas class="koma-crop-size" width="${across}" height="${down}" aria-hidden="true"></canvas>` +
    `<span class="koma-crop-room" style="--crop-across-size: ${across}; --crop-down-size: ${down}">` +
    `<span class="koma-crop" data-crop="${writeCrop(crop)}" style="${escapeHtml(`${cropStyle(crop)}${framed}`)}">${drawn}</span></span>`
  )
}

/** Nothing cut: a framed picture is drawn as a picture cropped by nothing, in a frame its size. */
const WHOLE: Crop = { top: 0, right: 0, bottom: 0, left: 0 }

/** Shown child elements rendered into a figure's media region, separated from its caption (LANG-034). */
export type FigureShown = {
  media: string
  caption: string
  chart: boolean
  count: number
}

/** The image comes from src/alt; authored body blocks are the visible caption. */
export function figureContent(
  k: Node,
  caption: string,
  cx: RenderContext,
  shown?: FigureShown,
): string {
  const image = nodes(k).find((child) => child.generated === 'figure-image')
  const drawn = image ? renderInlines([image], cx) : ''
  // Cropped, the picture is held in a frame of the part it shows (LANG-004, 7m).
  const crop = readCrop(text(k, 'crop'))
  // Only a picture is cut: a missing one's words or a PDF page not drawn yet are left whole.
  const picture = /^<img |^<span class="diagram pdf-figure"/.test(drawn)
  // The figure's line frames the picture as drawn, not its caption (LANG-004). The frame the
  // crop draws is as large as the picture shown, whatever room the figure gives it.
  const frame = picture
    ? readElementStyle(text(k, 'style') ?? '', undefined, PICTURE_FRAME).css
    : ''
  const cropped = picture && crop && !uncut(crop) ? crop : frame ? WHOLE : undefined
  const imageMedia = cropped ? croppedMedia(cropped, drawn, frame) : drawn
  // Shown child elements ([image], [chart], [diagram], [math], [code]) draw in the media region;
  // two or more sit side by side in equal columns, with one shared caption below (LANG-034, CHT-001).
  if (shown) {
    const total = (imageMedia ? 1 : 0) + shown.count
    const multi = total >= 2
    const leadMedia =
      multi && imageMedia ? `<div class="koma-figure-item">${imageMedia}</div>` : imageMedia
    const media = `${leadMedia}${shown.media}`
    const attrs = `${cropped ? ' data-cropped=""' : ''}${shown.chart ? ' data-chart-media=""' : ''}${multi ? ` data-multi-media="" style="--figure-media-cols: ${total}"` : ''}`
    return `<figure class="koma-figure"><div class="koma-figure-media"${attrs}>${media}</div>${shown.caption ? `<figcaption>${shown.caption}</figcaption>` : ''}</figure>`
  }
  return `<figure class="koma-figure"><div class="koma-figure-media"${cropped ? ' data-cropped=""' : ''}>${imageMedia}</div>${caption ? `<figcaption>${caption}</figcaption>` : ''}</figure>`
}
