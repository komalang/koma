/**
 * PNG files written without a browser, for test fixtures. Every picture is invented here, so
 * the tests need no image files in the repository.
 */

import { crc32, deflateSync } from 'node:zlib'

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data])
  const sum = Buffer.alloc(4)
  sum.writeUInt32BE(crc32(body))
  return Buffer.concat([length, body, sum])
}

/**
 * An 8-bit PNG from raw scanlines, each already led by its filter byte. `colour` is the PNG
 * colour type (0 greyscale, 2 RGB); `level` is the deflate level.
 */
export function encodePng(
  width: number,
  height: number,
  colour: 0 | 2,
  scanlines: Buffer,
  level?: number,
): Uint8Array {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8 // bit depth
  header[9] = colour
  return new Uint8Array(
    Buffer.concat([
      SIGNATURE,
      chunk('IHDR', header),
      chunk('IDAT', deflateSync(scanlines, level === undefined ? {} : { level })),
      chunk('IEND', Buffer.alloc(0)),
    ]),
  )
}

/** A plain greyscale PNG of the given size and shade. */
export function greyPng(width: number, height: number, shade = 0x60): Uint8Array {
  const row = Buffer.alloc(width + 1, shade)
  row[0] = 0 // no filter
  return encodePng(width, height, 0, Buffer.concat(Array.from({ length: height }, () => row)))
}

/** A PNG of random colour noise from `seed`, `size` pixels square: about 3 × size² bytes. */
export function noisePng(size: number, seed: number): Uint8Array {
  const pixels = Buffer.alloc((size * 3 + 1) * size)
  let state = (seed * 2654435761) >>> 0 || 1
  for (let at = 0; at < pixels.length; at++) {
    if (at % (size * 3 + 1) === 0) continue // filter byte: none
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    pixels[at] = state & 0xff
  }
  return encodePng(size, size, 2, pixels, 1)
}
