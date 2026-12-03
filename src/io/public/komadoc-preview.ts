/**
 * A package's optional cover, `Content.textbundle/preview.png` (KDOC-013). It is only a
 * picture of the first page for choosers and file browsers: never read as content, never needed
 * to open the package, and dropped rather than refused when it is not a small PNG.
 */

/** The cover's name inside the TextBundle directory. */
export const KOMADOC_PREVIEW = 'preview.png'
/** The most bytes a cover may have. */
export const PREVIEW_MAX_BYTES = 256 * 1024
/** The widest cover, in pixels. */
export const PREVIEW_MAX_WIDTH = 640
/** The tallest cover, in pixels: room for a portrait page twice as tall as it is wide. */
export const PREVIEW_MAX_HEIGHT = 1280

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
/** `IEND`, empty, with its fixed checksum: the last twelve bytes of every PNG. */
const END = [0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]

/**
 * The cover as a copy when `bytes` are a PNG within the bounds (KDOC-013): the signature, an
 * `IHDR` header first with a size inside 640 by 1280 pixels, and `IEND` last, in at most 256 KiB.
 * Anything else is no cover at all.
 */
export function komaDocPreview(bytes: Uint8Array | undefined): Uint8Array | undefined {
  if (!bytes || bytes.length > PREVIEW_MAX_BYTES || bytes.length < 8 + 25 + 12) return undefined
  if (SIGNATURE.some((byte, at) => bytes[at] !== byte)) return undefined
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const header = String.fromCharCode(...bytes.subarray(12, 16))
  if (view.getUint32(8) !== 13 || header !== 'IHDR') return undefined
  const width = view.getUint32(16),
    height = view.getUint32(20)
  if (width < 1 || height < 1 || width > PREVIEW_MAX_WIDTH || height > PREVIEW_MAX_HEIGHT)
    return undefined
  const tail = bytes.length - END.length
  if (END.some((byte, at) => bytes[tail + at] !== byte)) return undefined
  return new Uint8Array(bytes)
}
