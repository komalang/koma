import assets from './text-font-assets.json'
import { TextFontError, type TextFontId } from './text-fonts'

/** Exact reviewed stock bytes, not an arbitrary URL/font admission API. */
export async function inlineTextFont(
  id: TextFontId,
  url: string,
  signal?: AbortSignal,
): Promise<string> {
  signal?.throwIfAborted()
  const expected = assets[id]
  const fail = (reason: string): never => {
    throw new TextFontError(id, reason)
  }
  const response = await fetch(url, { redirect: 'error', signal: signal ?? null }).catch(() => {
    signal?.throwIfAborted()
    return undefined
  })
  if (signal?.aborted) {
    void response?.body?.cancel().catch(() => {})
    signal.throwIfAborted()
  }
  if (!response?.ok || !response.body) {
    void response?.body?.cancel().catch(() => {})
    return fail('font data unavailable')
  }
  const size = response.headers.get('Content-Length')
  if (size !== null && (!/^\d+$/.test(size) || Number(size) !== expected.bytes)) {
    void response.body.cancel().catch(() => {})
    return fail('unexpected font size')
  }
  const reader = response.body.getReader(),
    bytes = new Uint8Array(expected.bytes)
  let length = 0
  let cancel = () => {}
  const aborted =
    signal &&
    new Promise<never>((_resolve, reject) => {
      cancel = () => {
        // Cancelling a custom stream can itself stay pending; it must not hold output open.
        void reader.cancel().catch(() => {})
        reject(signal.reason)
      }
      signal.addEventListener('abort', cancel, { once: true })
      if (signal.aborted) cancel()
    })
  try {
    for (;;) {
      const read = reader.read()
      const { done, value } = await (aborted ? Promise.race([read, aborted]) : read)
      signal?.throwIfAborted()
      if (done) break
      if (length + value.length > bytes.length) return fail('font data exceeds expected size')
      bytes.set(value, length)
      length += value.length
    }
  } catch (error) {
    void reader.cancel().catch(() => {})
    signal?.throwIfAborted()
    if (error instanceof TextFontError) throw error
    return fail('font data could not be read')
  } finally {
    signal?.removeEventListener('abort', cancel)
    reader.releaseLock()
  }
  return verified(id, bytes.subarray(0, length), signal)
}

/** The size, WOFF2 structure and reviewed SHA-256 of a stock font, then its data URL. */
async function verified(id: TextFontId, read: Uint8Array, signal?: AbortSignal): Promise<string> {
  const expected = assets[id]
  // An own buffer: the host's view may share memory, and digest takes a plain ArrayBuffer view.
  const bytes = new Uint8Array(read)
  const fail = (reason: string): never => {
    throw new TextFontError(id, reason)
  }
  const length = bytes.length
  if (length < 48 || length !== expected.bytes) return fail('truncated or unexpected font data')
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (
    header.getUint32(0) !== 0x774f4632 ||
    header.getUint32(4) !== 0x4f54544f ||
    header.getUint32(8) !== length ||
    !header.getUint16(12) ||
    header.getUint16(14) !== 0 ||
    !header.getUint32(16) ||
    !header.getUint32(20) ||
    header.getUint32(20) > length - 48
  )
    return fail('invalid WOFF2 structure')
  if (!globalThis.crypto?.subtle) return fail('font identity verification unavailable')
  const digest = await crypto.subtle.digest('SHA-256', bytes).catch(() => undefined)
  signal?.throwIfAborted()
  if (!digest) return fail('font identity verification unavailable')
  const hash = [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
  if (hash !== expected.sha256) return fail('font bytes do not match the reviewed asset')
  // The browser's own encoder where it has one, many times faster than building a string.
  const encode = (bytes as Uint8Array & { toBase64?: () => string }).toBase64
  if (encode) return `data:font/woff2;base64,${encode.call(bytes)}`
  const parts: string[] = []
  for (let offset = 0; offset < bytes.length; offset += 0x8000)
    parts.push(String.fromCharCode(...bytes.subarray(offset, offset + 0x8000)))
  return `data:font/woff2;base64,${btoa(parts.join(''))}`
}
