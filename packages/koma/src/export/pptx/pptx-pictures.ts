import type { MathRenderer } from '../../render/math/math-engine'
import { mathRendererFor } from '../../render/math/math-renderer'
import { pictureMotion } from '../../render/motion/still-pictures'
import { fileData } from '../files'
import { formulaSvg, sizedSvg } from '../formula'
import type { DrawnImage, Picture } from '../measure'
import { pxToInches } from '../units'

/**
 * What a picture's alt says to the library: its words, or a mark for none written and for words
 * written empty, as the library would put the picture's file name in either place.
 */
const NO_ALT = '\uE000no-alt\uE000'
export const DECORATIVE = '\uE000decorative\uE000'
const altOf = (alt: string | undefined) =>
  alt === undefined ? NO_ALT : alt === '' ? DECORATIVE : alt

/**
 * An SVG image with formula source or the diagram description as alt text: a formula as
 * MathJax draws it (Q-016), a diagram as the canvas does (DGM-006). It keeps
 * its own proportions, as large as fits where the canvas draws it, centred.
 */
export async function pictureImage(
  picture: Exclude<Picture, { kind: 'chart' }>,
  mathRenderer?: MathRenderer,
) {
  const { svg, ratio, alt } =
    picture.kind === 'formula'
      ? {
          ...(await formulaSvg(picture.tex, {
            display: true,
            color: picture.color,
            look: picture.look,
            // A formula whose element chose a font is drawn in it, as the page drew it (RND-003).
            mathRenderer: picture.font ? mathRendererFor(picture.font) : mathRenderer,
          })),
          alt: picture.tex,
        }
      : {
          svg: picture.svg,
          ratio: picture.w / picture.h,
          alt: picture.description,
        }
  const w = Math.min(picture.w, picture.h * ratio)
  const h = w / ratio
  return {
    data: `data:image/svg+xml;base64,${base64(sizedSvg(svg, w * PNG_SCALE, h * PNG_SCALE))}`,
    x: pxToInches(picture.x + (picture.w - w) / 2),
    y: pxToInches(picture.y + (picture.h - h) / 2),
    w: pxToInches(w),
    h: pxToInches(h),
    rotate: picture.r,
    altText: alt,
    ...(picture.opacity === undefined ? {} : { transparency: (1 - picture.opacity) * 100 }),
  }
}

/**
 * A picture file as PowerPoint takes it: its bytes, at its drawn place. An
 * SVG goes in as SVG, an animated GIF as itself; an APNG or animated WebP as its first frame.
 * A photo cut to fill its place is cut the same way. One that cannot be read is left out.
 */
export async function imageFile(image: DrawnImage) {
  const file = await fileData(image.src)
  if (!file) return undefined
  // PowerPoint plays a GIF; an APNG or animated WebP goes in as its first frame, a PNG (LANG-034).
  const motion = await pictureMotion(file)
  const data = motion && motion.kind !== 'gif' ? motion.still : file
  const place = {
    x: pxToInches(image.x),
    y: pxToInches(image.y),
    w: pxToInches(image.w),
    h: pxToInches(image.h),
    ...(image.opacity === undefined ? {} : { transparency: (1 - image.opacity) * 100 }),
  }
  // A figure's crop: the whole picture, cut to the part shown, which stays the picture's own in
  // PowerPoint and can be taken off there (LANG-004, 7m).
  if (image.crop) {
    const { top, right, bottom, left } = image.crop
    const w = place.w / (1 - left - right)
    const h = place.h / (1 - top - bottom)
    return {
      data,
      ...place,
      w,
      h,
      sizing: {
        type: 'crop' as const,
        x: left * w,
        y: top * h,
        w: place.w,
        h: place.h,
      },
      altText: altOf(image.alt),
    }
  }
  if (!image.cover) return { data, ...place, altText: altOf(image.alt) }
  // Cut to its place: PowerPoint reads the picture's own shape from its width and height.
  return {
    data,
    ...place,
    h: place.w * image.ratio,
    sizing: { type: 'cover' as const, w: place.w, h: place.h },
    altText: altOf(image.alt),
  }
}

/**
 * How many image pixels the fallback PNG has for each logical pixel. Apps
 * without SVG show that PNG, which is drawn at the SVG's own size.
 */
const PNG_SCALE = 2

/** UTF-8 text as base64. */
const base64 = (text: string) =>
  btoa(Array.from(new TextEncoder().encode(text), (byte) => String.fromCharCode(byte)).join(''))
