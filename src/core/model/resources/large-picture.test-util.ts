/** Synthetic picture bytes for the large-picture tests (AST-013): headers only, no real photos. */

const u32be = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
const u16be = (n: number) => [(n >>> 8) & 255, n & 255]
const u32le = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]
const u24le = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255]
const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0))

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc32 = (bytes: readonly number[]) => {
  let c = 0xffffffff
  for (const byte of bytes) c = (CRC[(c ^ byte) & 255] ?? 0) ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/** A PNG chunk with its length and CRC. */
export const pngChunk = (kind: string, data: readonly number[]) => [
  ...u32be(data.length),
  ...ascii(kind),
  ...data,
  ...u32be(crc32([...ascii(kind), ...data])),
]

/** The start of a PNG of this size: signature, IHDR, and an acTL chunk when it is animated. */
export function pngHeader(width: number, height: number, animated = false): Uint8Array {
  return new Uint8Array([
    0x89,
    ...ascii('PNG\r\n\x1a\n'),
    ...pngChunk('IHDR', [...u32be(width), ...u32be(height), 8, 2, 0, 0, 0]),
    ...(animated ? pngChunk('acTL', [...u32be(2), ...u32be(0)]) : []),
    ...pngChunk('IDAT', []),
    ...pngChunk('IEND', []),
  ])
}

/** An EXIF APP1 segment (big-endian TIFF) with an orientation, and a GPS pointer when asked. */
function exifSegment(options: { orientation?: number; gps?: boolean }): number[] {
  const entries: number[][] = []
  if (options.orientation !== undefined)
    entries.push([...u16be(0x0112), ...u16be(3), ...u32be(1), ...u16be(options.orientation), 0, 0])
  // The GPS IFD sits right after IFD0, with one latitude-reference entry.
  const ifd0Size = 2 + 12 * (entries.length + (options.gps ? 1 : 0)) + 4
  if (options.gps)
    entries.push([...u16be(0x8825), ...u16be(4), ...u32be(1), ...u32be(8 + ifd0Size)])
  const gpsIfd = options.gps
    ? [...u16be(1), ...u16be(1), ...u16be(2), ...u32be(2), ...ascii('N\0'), 0, 0, ...u32be(0)]
    : []
  const tiff = [
    ...ascii('MM'),
    ...u16be(42),
    ...u32be(8),
    ...u16be(entries.length),
    ...entries.flat(),
    ...u32be(0),
    ...gpsIfd,
  ]
  const body = [...ascii('Exif\0\0'), ...tiff]
  return [0xff, 0xe1, ...u16be(body.length + 2), ...body]
}

/** The start of a JPEG of this size, with EXIF when asked: SOI, APP1, SOF0 and SOS. */
export function jpegHeader(
  width: number,
  height: number,
  exif: { orientation?: number; gps?: boolean } = {},
): Uint8Array {
  return new Uint8Array([
    0xff,
    0xd8,
    ...(exif.orientation !== undefined || exif.gps ? exifSegment(exif) : []),
    0xff,
    0xc0,
    ...u16be(17),
    8,
    ...u16be(height),
    ...u16be(width),
    3,
    1,
    0x11,
    0,
    2,
    0x11,
    1,
    3,
    0x11,
    1,
    0xff,
    0xda,
    ...u16be(2),
  ])
}

/** A whole JPEG with an EXIF segment put in right after its SOI. */
export function withExif(
  jpeg: Uint8Array,
  exif: { orientation?: number; gps?: boolean },
): Uint8Array {
  return new Uint8Array([0xff, 0xd8, ...exifSegment(exif), ...jpeg.subarray(2)])
}

const riff = (chunks: number[]) =>
  new Uint8Array([...ascii('RIFF'), ...u32le(4 + chunks.length), ...ascii('WEBP'), ...chunks])

/** The start of an extended WebP of this size, with its alpha and animation flags. */
export function webpHeader(
  width: number,
  height: number,
  flags: { alpha?: boolean; animated?: boolean } = {},
): Uint8Array {
  const bits = (flags.alpha ? 0x10 : 0) | (flags.animated ? 0x02 : 0)
  return riff([
    ...ascii('VP8X'),
    ...u32le(10),
    bits,
    0,
    0,
    0,
    ...u24le(width - 1),
    ...u24le(height - 1),
  ])
}

/** The start of a lossless WebP of this size. */
export function webpLosslessHeader(width: number, height: number): Uint8Array {
  const bits = ((width - 1) & 0x3fff) | (((height - 1) & 0x3fff) << 14)
  return riff([...ascii('VP8L'), ...u32le(5), 0x2f, ...u32le(bits)])
}

/** The start of a lossy WebP of this size. */
export function webpLossyHeader(width: number, height: number): Uint8Array {
  return riff([
    ...ascii('VP8 '),
    ...u32le(10),
    0,
    0,
    0,
    0x9d,
    0x01,
    0x2a,
    width & 255,
    (width >>> 8) & 0x3f,
    height & 255,
    (height >>> 8) & 0x3f,
  ])
}
