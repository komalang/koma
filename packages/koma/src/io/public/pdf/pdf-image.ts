/**
 * A picture a PDF figure carries, as PDF.js decodes it, written as a PNG data URL so the figure's
 * SVG can hold it beside its vector drawing (AST-005). The pixels are the PDF's own; nothing of the
 * page around them is turned into pixels.
 */

import { undrawn } from './pdf-fix'

/** PDF.js ImageKind: 1-bit grey (1 is white), 8-bit RGB, 8-bit RGBA. */
const GRAY_1BPP = 1
const RGB_24BPP = 2
const RGBA_32BPP = 3

/** The largest picture side and area kept, as a PDF viewer would refuse beyond them. */
const MAX_SIDE = 16384
const MAX_PIXELS = 40_000_000

export interface PdfImageData {
  width: number
  height: number
  kind?: number
  data?: ArrayLike<number>
  bitmap?: unknown
}

/** The picture's pixels as RGBA rows, top row first. */
export function rgbaPixels(image: PdfImageData): Uint8Array {
  const { width, height, kind, data } = image
  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > MAX_SIDE ||
    height > MAX_SIDE ||
    width * height > MAX_PIXELS
  )
    throw undrawn('ImageSize')
  if (!data) throw undrawn('ImageData')
  const out = new Uint8Array(width * height * 4)
  if (kind === RGBA_32BPP) {
    if (data.length < out.length) throw undrawn('ImageIncomplete')
    for (let i = 0; i < out.length; i++) out[i] = Number(data[i])
  } else if (kind === RGB_24BPP) {
    if (data.length < width * height * 3) throw undrawn('ImageIncomplete')
    for (let p = 0, s = 0, d = 0; p < width * height; p++, s += 3, d += 4) {
      out[d] = Number(data[s])
      out[d + 1] = Number(data[s + 1])
      out[d + 2] = Number(data[s + 2])
      out[d + 3] = 255
    }
  } else if (kind === GRAY_1BPP) {
    const stride = Math.ceil(width / 8)
    if (data.length < stride * height) throw undrawn('ImageIncomplete')
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const white = (Number(data[y * stride + (x >> 3)]) >> (7 - (x & 7))) & 1
        const d = (y * width + x) * 4
        out[d] = out[d + 1] = out[d + 2] = white ? 255 : 0
        out[d + 3] = 255
      }
  } else throw undrawn('ImageKind')
  return out
}

const CRC = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(bytes: Uint8Array) {
  let c = 0xffffffff
  for (const byte of bytes) c = (CRC[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type: string, data: Uint8Array) {
  const out = new Uint8Array(12 + data.length)
  const view = new DataView(out.buffer)
  view.setUint32(0, data.length)
  const typed = new TextEncoder().encode(type)
  out.set(typed, 4)
  out.set(data, 8)
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)))
  return out
}

async function deflate(bytes: Uint8Array<ArrayBuffer>) {
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/** RGBA pixels as PNG bytes (8-bit RGBA, no filtering). */
export async function pngBytes(width: number, height: number, rgba: Uint8Array) {
  const raw = new Uint8Array((width * 4 + 1) * height)
  for (let y = 0; y < height; y++)
    raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1)
  const header = new Uint8Array(13)
  const view = new DataView(header.buffer)
  view.setUint32(0, width)
  view.setUint32(4, height)
  header.set([8, 6, 0, 0, 0], 8)
  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', await deflate(raw)),
    chunk('IEND', new Uint8Array()),
  ]
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}

function base64(bytes: Uint8Array) {
  let text = ''
  for (let i = 0; i < bytes.length; i += 0x8000)
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(text)
}

/** The PDF's picture as a PNG data URL. */
export async function pdfImageUrl(image: PdfImageData) {
  if (image.bitmap) throw undrawn('ImageData')
  return `data:image/png;base64,${base64(await pngBytes(image.width, image.height, rgbaPixels(image)))}`
}
