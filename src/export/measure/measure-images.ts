import { type BoxLook, boxLookOf } from '../look'
import { entranceTimingOf } from '../measure-motion'
import { alphaOf, insideLine, placeIn } from './measure-place'
import type { DrawnImage, Frame } from './measure-types'

/** How far into `room` a computed `object-position` part sets a picture: a share or a length. */
function offsetIn(position: string, room: number): number {
  const value = Number.parseFloat(position)
  if (!Number.isFinite(value)) return room / 2
  return position.endsWith('%') ? (room * value) / 100 : value
}

/** A picture's place in the slide, wherever it is drawn. */
export function imageOf(img: HTMLImageElement, section: HTMLElement): DrawnImage {
  // A cropped picture is the part its frame shows, at the frame's place (LANG-004, 7m).
  const entrance = entranceTimingOf(img)
  const motion = entrance ? { entrance } : {}
  const frame = img.parentElement?.matches('.koma-crop') ? img.parentElement : null
  if (frame) {
    const share = (name: string) => Number(frame.style.getPropertyValue(name)) || 0
    return {
      src: img.currentSrc || img.src,
      alt: img.getAttribute('alt') ?? undefined,
      ...insideLine(frame, placeIn(frame, section)),
      cover: false,
      ratio: img.naturalHeight / img.naturalWidth,
      crop: {
        top: share('--crop-top'),
        right: share('--crop-right'),
        bottom: share('--crop-bottom'),
        left: share('--crop-left'),
      },
      ...alphaOf(img),
      ...motion,
    }
  }
  const rect = placeIn(img, section)
  const style = getComputedStyle(img)
  const ratio = img.naturalHeight / img.naturalWidth
  // A picture fitted inside its element (object-fit: contain), as a bounded figure, a figure or
  // a picture alone in a column, or a paragraph of pictures alone, may be drawn smaller than its
  // element, which is cut to the room it has. PowerPoint needs the rectangle the picture itself
  // is painted in, at its own proportions, where `object-position` puts it in the element.
  const contained = style.objectFit === 'contain' && Number.isFinite(ratio) && ratio > 0
  const width = contained ? Math.min(rect.w, rect.h / ratio) : rect.w
  const height = contained ? width * ratio : rect.h
  const [across = '50%', down = '50%'] = style.objectPosition.split(/\s+/)
  return {
    src: img.currentSrc || img.src,
    alt: img.getAttribute('alt') ?? undefined,
    x: rect.x + offsetIn(across, rect.w - width),
    y: rect.y + offsetIn(down, rect.h - height),
    w: width,
    h: height,
    cover: style.objectFit === 'cover',
    ratio,
    ...alphaOf(img),
    ...motion,
  }
}

/**
 * The lines figures draw round their pictures (LANG-004), each a shape with no fill at the
 * picture's frame, drawn over the picture as the page draws it.
 */
export function pictureLinesOf(section: HTMLElement): Frame[] {
  return [...section.querySelectorAll<HTMLElement>('.koma-figure-media .koma-crop')].flatMap(
    (frame) => {
      const look = boxLookOf(frame)
      const { line, bar, sides, shape, radius } = look
      if (!line && !bar && !sides) return []
      const drawn: BoxLook = {
        ...(line ? { line } : {}),
        ...(bar ? { bar } : {}),
        ...(sides ? { sides } : {}),
        ...(shape === 'round' && radius ? { shape, radius } : {}),
      }
      // PowerPoint draws a line across its shape's edge, the page inside its box: one line all
      // round goes half its width in, so it meets the picture as drawn.
      const place = placeIn(frame, section)
      const half = line ? line.width / 2 : 0
      const entrance = entranceTimingOf(frame)
      return [
        {
          ...place,
          ...(entrance ? { entrance } : {}),
          x: place.x + half,
          y: place.y + half,
          w: place.w - 2 * half,
          h: place.h - 2 * half,
          paragraphs: [],
          pictures: [],
          look: drawn,
        },
      ]
    },
  )
}
