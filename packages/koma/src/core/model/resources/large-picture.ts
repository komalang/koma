/**
 * Large raster pictures (AST-013): which ones are downscaled when they are inserted, to what size
 * and in which format, and what `koma check --layout` reports. Pure: the bytes are read here, the
 * pixels are drawn by the app.
 */
import { pictureReferences } from './picture-folder'

/** A picture is large when its longest side is longer than this, in pixels... */
const LARGE_PICTURE_SIDE = 3840
/** ...or its file is bigger than this, in bytes (2 MB). */
const LARGE_PICTURE_BYTES = 2_000_000
/** The quality a downscaled JPEG is written at. */
export const DOWNSCALED_JPEG_QUALITY = 0.85

export type RasterType = 'image/png' | 'image/jpeg' | 'image/webp'

/** What the first bytes of a raster picture say about it. */
export interface PictureHeader {
  type: RasterType
  /** As stored, before any EXIF orientation. */
  width: number
  height: number
  /** More than one frame (APNG, animated WebP): never redrawn, it would lose its motion. */
  animated: boolean
  /** The EXIF orientation, 1 to 8, when the picture carries one. */
  orientation?: number
  /** Whether the picture carries EXIF GPS information. */
  gps: boolean
}

const ascii = (bytes: Uint8Array, at: number, length: number) =>
  String.fromCharCode(...bytes.subarray(at, at + length))
const u16be = (b: Uint8Array, at: number) => ((b[at] ?? 0) << 8) | (b[at + 1] ?? 0)
const u16le = (b: Uint8Array, at: number) => (b[at] ?? 0) | ((b[at + 1] ?? 0) << 8)
const u32be = (b: Uint8Array, at: number) => u16be(b, at) * 65536 + u16be(b, at + 2)
const u24le = (b: Uint8Array, at: number) =>
  (b[at] ?? 0) | ((b[at + 1] ?? 0) << 8) | ((b[at + 2] ?? 0) << 16)
const u32le = (b: Uint8Array, at: number) => u24le(b, at) + (b[at + 3] ?? 0) * 16777216

/** The orientation and whether there is GPS in a TIFF-structured EXIF block. */
function readExif(bytes: Uint8Array): { orientation?: number; gps: boolean } {
  const order = ascii(bytes, 0, 2)
  if (order !== 'II' && order !== 'MM') return { gps: false }
  const little = order === 'II'
  const u16 = (at: number) => (little ? u16le(bytes, at) : u16be(bytes, at))
  const u32 = (at: number) => (little ? u32le(bytes, at) : u32be(bytes, at))
  const ifd = u32(4)
  const count = u16(ifd)
  let orientation: number | undefined
  let gps = false
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12
    if (entry + 12 > bytes.length) break
    const tag = u16(entry)
    if (tag === 0x0112) {
      const value = u16(entry + 8)
      if (value >= 1 && value <= 8) orientation = value
    } else if (tag === 0x8825) gps = true
  }
  return orientation === undefined ? { gps } : { orientation, gps }
}

function readPng(bytes: Uint8Array): PictureHeader | undefined {
  if (ascii(bytes, 12, 4) !== 'IHDR') return undefined
  const header: PictureHeader = {
    type: 'image/png',
    width: u32be(bytes, 16),
    height: u32be(bytes, 20),
    animated: false,
    gps: false,
  }
  for (let at = 8; at + 8 <= bytes.length; ) {
    const length = u32be(bytes, at)
    const kind = ascii(bytes, at + 4, 4)
    if (kind === 'acTL') header.animated = true
    if (kind === 'eXIf') {
      const exif = readExif(bytes.subarray(at + 8, at + 8 + length))
      if (exif.orientation !== undefined) header.orientation = exif.orientation
      header.gps = exif.gps
    }
    if (kind === 'IDAT' || kind === 'IEND') break
    at += 12 + length
  }
  return header
}

function readJpeg(bytes: Uint8Array): PictureHeader | undefined {
  let exif: { orientation?: number; gps: boolean } = { gps: false }
  for (let at = 2; at + 4 <= bytes.length; ) {
    if (bytes[at] !== 0xff) return undefined
    const marker = bytes[at + 1] ?? 0
    if (marker === 0xff) {
      at++
      continue
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      at += 2
      continue
    }
    const length = u16be(bytes, at + 2)
    if (marker === 0xe1 && ascii(bytes, at + 4, 6) === 'Exif\0\0')
      exif = readExif(bytes.subarray(at + 10, at + 2 + length))
    const frame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)
    if (frame)
      return {
        type: 'image/jpeg',
        width: u16be(bytes, at + 7),
        height: u16be(bytes, at + 5),
        animated: false,
        ...exif,
      }
    if (marker === 0xda || marker === 0xd9) return undefined
    at += 2 + length
  }
  return undefined
}

function readWebp(bytes: Uint8Array): PictureHeader | undefined {
  const chunk = ascii(bytes, 12, 4)
  const header = (width: number, height: number, animated = false): PictureHeader => ({
    type: 'image/webp',
    width,
    height,
    animated,
    gps: false,
  })
  if (chunk === 'VP8 ') {
    if (u24le(bytes, 23) !== 0x2a019d) return undefined
    return header(u16le(bytes, 26) & 0x3fff, u16le(bytes, 28) & 0x3fff)
  }
  if (chunk === 'VP8L') {
    if (bytes[20] !== 0x2f) return undefined
    const bits = u32le(bytes, 21)
    return header((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1)
  }
  if (chunk === 'VP8X') {
    const flags = bytes[20] ?? 0
    const found = header(u24le(bytes, 24) + 1, u24le(bytes, 27) + 1, (flags & 0x02) !== 0)
    for (let at = 12; at + 8 <= bytes.length; ) {
      const kind = ascii(bytes, at, 4)
      const length = u32le(bytes, at + 4)
      if (kind === 'EXIF') {
        let exif = bytes.subarray(at + 8, at + 8 + length)
        if (ascii(exif, 0, 6) === 'Exif\0\0') exif = exif.subarray(6)
        const read = readExif(exif)
        if (read.orientation !== undefined) found.orientation = read.orientation
        found.gps = read.gps
      }
      at += 8 + length + (length % 2)
    }
    return found
  }
  return undefined
}

/** The kind, size and metadata of a PNG, JPEG or WebP picture; nothing for anything else. */
export function readPictureHeader(bytes: Uint8Array): PictureHeader | undefined {
  try {
    if (bytes[0] === 0x89 && ascii(bytes, 1, 3) === 'PNG') return readPng(bytes)
    if (bytes[0] === 0xff && bytes[1] === 0xd8) return readJpeg(bytes)
    if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') return readWebp(bytes)
  } catch {
    return undefined
  }
  return undefined
}

/** Whether a picture of this size is large: longest side over 3840 px, or a file over 2 MB. */
export const isLargePicture = (width: number, height: number, bytes: number): boolean =>
  Math.max(width, height) > LARGE_PICTURE_SIDE || bytes > LARGE_PICTURE_BYTES

/** The size a picture is redrawn at: its longest side at most 3840 px, the ratio kept. */
export function downscaledSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, LARGE_PICTURE_SIDE / Math.max(width, height))
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

/** The size a picture shows at once its EXIF orientation is applied: 5 to 8 turn it a quarter. */
export const orientedSize = (width: number, height: number, orientation = 1) =>
  orientation >= 5 && orientation <= 8 ? { width: height, height: width } : { width, height }

/**
 * The format a downscaled picture is written in: PNG stays PNG and JPEG stays JPEG; WebP becomes
 * PNG when it has transparency and JPEG when it has none, so PowerPoint can show it.
 */
export function downscaledType(type: RasterType, transparent: boolean): 'image/png' | 'image/jpeg' {
  if (type === 'image/png') return 'image/png'
  if (type === 'image/jpeg') return 'image/jpeg'
  return transparent ? 'image/png' : 'image/jpeg'
}

/** A file name with the extension of `type`, kept as it was when it already names that type. */
export function downscaledName(name: string, type: 'image/png' | 'image/jpeg'): string {
  const keeps = type === 'image/png' ? /\.png$/i : /\.jpe?g$/i
  if (keeps.test(name)) return name
  const extension = type === 'image/png' ? '.png' : '.jpg'
  const dot = name.lastIndexOf('.')
  return `${dot > 0 ? name.slice(0, dot) : name}${extension}`
}

/** Whether any pixel of RGBA data is not fully opaque. */
export function hasTransparency(rgba: ArrayLike<number>): boolean {
  for (let i = 3; i < rgba.length; i += 4) if ((rgba[i] ?? 255) < 255) return true
  return false
}

/** A file size as the notice says it, in MB: one decimal below 10, whole above. */
export function megabytes(bytes: number): string {
  const mb = bytes / 1_000_000
  if (mb >= 10) return String(Math.round(mb))
  if (mb < 0.1) return String(Math.max(0.01, Math.round(mb * 100) / 100))
  const one = Math.round(mb * 10) / 10
  return one >= 10 ? '10' : String(one)
}

/** A picture in a deck that is large (AST-013), as `koma check --layout` reports it. */
export interface LargePictureFinding {
  /** The line, from 1, where the deck first names the picture. */
  line: number
  path: string
  width: number
  height: number
  bytes: number
}

/**
 * The large PNG, JPEG and WebP pictures a deck's text shows, each once, read by `read` from the
 * deck's folder or package by path; a picture `read` cannot give is passed over (other findings
 * say it is missing). Web addresses and paths that leave the deck's folder are not read.
 */
export function largePictures(
  source: string,
  read: (path: string) => Uint8Array | undefined,
): LargePictureFinding[] {
  const found: LargePictureFinding[] = []
  const seen = new Set<string>()
  for (const reference of pictureReferences(source)) {
    const written = reference.split(/[?#]/)[0]?.trim() ?? ''
    let path = written
    try {
      path = decodeURI(written)
    } catch {
      // Kept as written.
    }
    path = path.replace(/^\.\//, '')
    const parts = path.split('/')
    if (
      path === '' ||
      /^[a-z][a-z\d+.-]*:/i.test(path) ||
      /^[/\\]/.test(path) ||
      parts.includes('..') ||
      seen.has(path)
    )
      continue
    seen.add(path)
    const bytes = read(path)
    const header = bytes && readPictureHeader(bytes)
    if (!bytes || !header || header.animated) continue
    if (!isLargePicture(header.width, header.height, bytes.length)) continue
    const at = source.indexOf(written)
    const shown = orientedSize(header.width, header.height, header.orientation)
    found.push({
      line: at < 0 ? 1 : source.slice(0, at).split('\n').length,
      path,
      ...shown,
      bytes: bytes.length,
    })
  }
  return found
}
