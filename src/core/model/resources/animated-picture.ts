/**
 * Whether a picture's bytes are an animation (LANG-034): a GIF with more than one frame, a PNG
 * with an animation control chunk (APNG), or a WebP marked animated. Read from the bytes alone,
 * never the file name, so a renamed file is read as what it is. Pure.
 */
export type AnimatedPicture = 'gif' | 'apng' | 'webp'

const ascii = (bytes: Uint8Array, at: number, length: number) =>
  at + length <= bytes.length ? String.fromCharCode(...bytes.subarray(at, at + length)) : ''

/** Steps over a GIF's data sub-blocks from `at`, to the byte after their terminator. */
function skipSubBlocks(bytes: Uint8Array, at: number): number {
  let next = at
  while (next < bytes.length) {
    const size = bytes[next] ?? 0
    next += 1
    if (size === 0) return next
    next += size
  }
  return bytes.length
}

/**
 * How many frames a GIF draws, counting up to two (one is a still picture), and whether its
 * bytes ran out before it was known: a GIF is read in parts, as far as its second frame.
 */
function gifFrames(bytes: Uint8Array): { frames: number; ranOut: boolean } {
  const packed = bytes[10] ?? 0
  let at = 13 + (packed & 0x80 ? 3 * 2 ** ((packed & 0x07) + 1) : 0)
  let frames = 0
  while (at < bytes.length && frames < 2) {
    const block = bytes[at]
    if (block === 0x2c) {
      frames += 1
      const local = bytes[at + 9] ?? 0
      at += 10 + (local & 0x80 ? 3 * 2 ** ((local & 0x07) + 1) : 0)
      // The LZW code size, then the frame's data.
      at = skipSubBlocks(bytes, at + 1)
    } else if (block === 0x21) at = skipSubBlocks(bytes, at + 2)
    else return { frames, ranOut: false }
  }
  return { frames, ranOut: frames < 2 && at >= bytes.length }
}

/** Whether the first part of a GIF ends before it tells whether the GIF moves: read more of it. */
export function gifNeedsMore(bytes: Uint8Array): boolean {
  const head = ascii(bytes, 0, 6)
  return (head === 'GIF87a' || head === 'GIF89a') && gifFrames(bytes).ranOut
}

const uint32 = (bytes: Uint8Array, at: number) =>
  (((bytes[at] ?? 0) << 24) | ((bytes[at + 1] ?? 0) << 16) | ((bytes[at + 2] ?? 0) << 8)) +
  (bytes[at + 3] ?? 0)

/** Whether a PNG has an animation control chunk before its image data, and more than one frame. */
function apng(bytes: Uint8Array): boolean {
  let at = 8
  while (at + 8 <= bytes.length) {
    const length = uint32(bytes, at) >>> 0
    const type = ascii(bytes, at + 4, 4)
    if (type === 'acTL') return uint32(bytes, at + 8) >>> 0 > 1
    if (type === 'IDAT' || type === 'IEND') return false
    at += 12 + length
  }
  return false
}

/** Whether a WebP's extended header (VP8X) sets its animation flag. */
function animatedWebp(bytes: Uint8Array): boolean {
  if (ascii(bytes, 12, 4) === 'VP8X') return ((bytes[20] ?? 0) & 0x02) !== 0
  return false
}

/** The kind of animation `bytes` hold, or undefined for a still picture or anything else. */
export function animatedPicture(bytes: Uint8Array): AnimatedPicture | undefined {
  const head = ascii(bytes, 0, 6)
  if (head === 'GIF87a' || head === 'GIF89a') return gifFrames(bytes).frames > 1 ? 'gif' : undefined
  if (ascii(bytes, 1, 3) === 'PNG' && bytes[0] === 0x89) return apng(bytes) ? 'apng' : undefined
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP')
    return animatedWebp(bytes) ? 'webp' : undefined
  return undefined
}
