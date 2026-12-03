/**
 * How large a picture is drawn, read from its first bytes, so a picture still arriving can keep
 * its room on the page (GH-004): a stand-in of the same intrinsic size is drawn in its place, and
 * nothing moves when the picture itself comes. Pure.
 */
import { orientedSize, readPictureHeader } from './large-picture'

/** The root attributes that give a picture its intrinsic size, as an SVG root would carry them. */
export interface PictureSize {
  width?: string
  height?: string
  viewBox?: string
}

/** A length an SVG root may give: a number with an optional unit. */
const LENGTH = /^\s*(\d+(?:\.\d+)?|\.\d+)(px|pt|pc|cm|mm|in|em|ex|%)?\s*$/
/** A view box: four numbers. */
const VIEW_BOX = /^\s*-?[\d.]+(?:[\s,]+-?[\d.]+){3}\s*$/
/** How far into an SVG its root tag is looked for. */
const SVG_HEAD = 4096

const ascii = (bytes: Uint8Array, at: number, length: number) =>
  String.fromCharCode(...bytes.subarray(at, at + length))

/** An SVG root's width, height and view box, once its tag is complete in `bytes`. */
function svgSize(bytes: Uint8Array): PictureSize | undefined {
  // Comments before the root are skipped; a root not found in the head tells nothing, so the
  // picture shows its alternative text until it comes rather than a guessed size.
  const text = new TextDecoder().decode(bytes.subarray(0, SVG_HEAD)).replace(/<!--[\s\S]*?-->/g, '')
  const root = /<svg\b([^>]*)>/i.exec(text)
  if (!root) return undefined
  const attributes = root[1] ?? ''
  const read = (name: string) =>
    new RegExp(`(?:^|\\s)${name}\\s*=\\s*("([^"]*)"|'([^']*)')`).exec(attributes)
  const size: PictureSize = {}
  for (const name of ['width', 'height'] as const) {
    const found = read(name)
    const value = found?.[2] ?? found?.[3]
    if (value !== undefined && LENGTH.test(value)) size[name] = value.trim()
  }
  const box = read('viewBox')
  const value = box?.[2] ?? box?.[3]
  if (value !== undefined && VIEW_BOX.test(value)) size.viewBox = value.trim().replace(/\s+/g, ' ')
  return size
}

/**
 * The intrinsic size of the picture at `path` from its first `bytes`, or undefined while more
 * bytes are needed or it cannot be told. PNG, JPEG, WebP and GIF give pixels
 * (turned as their EXIF orientation turns them); an SVG gives its root's width, height and view
 * box as written. A PDF figure is drawn otherwise and has none.
 */
export function pictureSize(path: string, bytes: Uint8Array): PictureSize | undefined {
  if (/\.svg$/i.test(path)) return svgSize(bytes)
  if (ascii(bytes, 0, 4) === 'GIF8' && bytes.length >= 10)
    return {
      width: String((bytes[6] ?? 0) | ((bytes[7] ?? 0) << 8)),
      height: String((bytes[8] ?? 0) | ((bytes[9] ?? 0) << 8)),
    }
  const header = readPictureHeader(bytes)
  if (!header?.width || !header.height) return undefined
  const turned = orientedSize(header.width, header.height, header.orientation)
  return { width: String(turned.width), height: String(turned.height) }
}

/** What a stand-in's URL begins with, so a drawn picture can say it is one. */
export const STAND_IN = 'data:image/svg+xml;koma=stand-in,'

/** An empty picture of `size`: drawn where a picture still arriving goes, it takes the same room. */
export function standInUrl(size: PictureSize): string {
  const attributes = (['width', 'height', 'viewBox'] as const)
    .filter((name) => size[name] !== undefined)
    .map((name) => ` ${name}="${size[name]}"`)
    .join('')
  return `${STAND_IN}${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg"${attributes}/>`)}`
}
