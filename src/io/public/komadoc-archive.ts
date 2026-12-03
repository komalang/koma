import {
  assetPath,
  MAX_ARCHIVE_BYTES,
  MAX_ASSET_BYTES,
  MAX_DOCUMENT_BYTES,
  MAX_SOURCE_BYTES,
} from './document-assets'
import type { DocumentByteFile } from './document-files'
import { withBuiltInThemeFrozen } from './komadoc-builtin-theme'
import { assertKomaDocFonts } from './komadoc-fonts'
import { parseKomaDocInfo } from './komadoc-info'
import { KOMADOC_PREVIEW, komaDocPreview, PREVIEW_MAX_BYTES } from './komadoc-preview'
import { readText, writeText } from './text-format'

const MAX_ENTRIES = 512
const decoder = new TextDecoder('utf-8', { fatal: true })
const sourceDecoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

interface Entry {
  name: string
  compressed: number
  size: number
  crc: number
  local: number
  method: number
  flags: number
  /** A cover too large to be one (KDOC-013): checked as an entry, never decompressed. */
  ignored?: boolean
}

interface ByteStream {
  on(event: 'data', callback: (chunk: Uint8Array) => void): ByteStream
  on(event: 'error', callback: (error: Error) => void): ByteStream
  on(event: 'end', callback: () => void): ByteStream
  pause(): void
  resume(): void
}

/** Reject ambiguous, oversized or unsafe ZIP structures before invoking a decompressor. */
function inspect(bytes: Uint8Array): { entries: Entry[]; root: string } {
  if (bytes.length < 22 || bytes.length > MAX_ARCHIVE_BYTES) throw Error('Invalid archive size')
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let end = -1
  for (let at = bytes.length - 22; at >= Math.max(0, bytes.length - 65557); at--)
    if (
      v.getUint32(at, true) === 0x06054b50 &&
      at + 22 + v.getUint16(at + 20, true) === bytes.length
    ) {
      end = at
      break
    }
  if (end < 0 || v.getUint16(end + 4, true) || v.getUint16(end + 6, true))
    throw Error('Invalid or multi-disk ZIP')
  const count = v.getUint16(end + 10, true),
    size = v.getUint32(end + 12, true),
    start = v.getUint32(end + 16, true)
  if (count !== v.getUint16(end + 8, true) || count > MAX_ENTRIES || start + size !== end)
    throw Error('Invalid ZIP directory')
  const entries: Entry[] = [],
    known = new Set<string>()
  let root = ''
  let at = start,
    expanded = 0
  for (let i = 0; i < count; i++) {
    if (at + 46 > end || v.getUint32(at, true) !== 0x02014b50) throw Error('Invalid ZIP entry')
    const flags = v.getUint16(at + 8, true),
      method = v.getUint16(at + 10, true)
    const compressed = v.getUint32(at + 20, true),
      unpacked = v.getUint32(at + 24, true)
    const n = v.getUint16(at + 28, true),
      extra = v.getUint16(at + 30, true),
      comment = v.getUint16(at + 32, true)
    const local = v.getUint32(at + 42, true),
      next = at + 46 + n + extra + comment
    if (
      next > end ||
      flags & 0x41 ||
      (method !== 0 && method !== 8) ||
      compressed === 0xffffffff ||
      unpacked === 0xffffffff ||
      local === 0xffffffff
    )
      throw Error('Unsupported ZIP entry')
    const raw = bytes.subarray(at + 46, at + 46 + n)
    if (!(flags & 0x800) && raw.some((c) => c >= 128))
      throw Error('Ambiguous ZIP filename encoding')
    const name = decoder.decode(raw)
    const slash = name.indexOf('/')
    if (!root && slash > 0) {
      const directory = name.slice(0, slash)
      if (!directory.endsWith('.textbundle')) throw Error('Missing TextBundle root')
      assetPath(directory)
      root = `${directory}/`
    }
    if (!root || !name.startsWith(root) || name.includes('\\') || name.includes('\0'))
      throw Error('Unsafe ZIP path')
    const part = name.slice(root.length)
    if (part && !part.endsWith('/')) {
      assetPath(part)
      if (
        part !== 'info.json' &&
        part !== 'text.koma' &&
        part !== KOMADOC_PREVIEW &&
        !part.startsWith('assets/')
      )
        throw Error('Unexpected Koma document entry')
    } else if (part && part !== 'assets/' && !part.startsWith('assets/'))
      throw Error('Unexpected directory')
    if (part.endsWith('/')) assetPath(part.slice(0, -1))
    const key = name.normalize('NFC').toLowerCase()
    if (known.has(key)) throw Error('Duplicate ZIP entry')
    known.add(key)
    if (name.endsWith('/') && (unpacked !== 0 || compressed !== 0))
      throw Error('Nonempty ZIP directory')
    const unixMode = v.getUint32(at + 38, true) >>> 16
    if ((unixMode & 0xf000) === 0xa000) throw Error('Symbolic links are not allowed')
    // An oversized cover is left unread rather than refusing the package (KDOC-013).
    const ignored =
      part === KOMADOC_PREVIEW && (unpacked > PREVIEW_MAX_BYTES || compressed > PREVIEW_MAX_BYTES)
    if (
      !ignored &&
      unpacked >
        (part === 'text.koma' ? MAX_SOURCE_BYTES : part === 'info.json' ? 65536 : MAX_ASSET_BYTES)
    )
      throw Error('Archive entry too large')
    if (!ignored) expanded += unpacked
    if (
      expanded > MAX_DOCUMENT_BYTES ||
      local + 30 > start ||
      v.getUint32(local, true) !== 0x04034b50
    )
      throw Error('Archive contents exceed the limit')
    const localName = v.getUint16(local + 26, true),
      localExtra = v.getUint16(local + 28, true)
    const body = local + 30 + localName + localExtra
    if (
      body + compressed > start ||
      v.getUint16(local + 6, true) !== flags ||
      v.getUint16(local + 8, true) !== method ||
      decoder.decode(bytes.subarray(local + 30, local + 30 + localName)) !== name
    )
      throw Error('ZIP local entry disagrees with its directory')
    if (
      !(flags & 8) &&
      (v.getUint32(local + 14, true) !== v.getUint32(at + 16, true) ||
        v.getUint32(local + 18, true) !== compressed ||
        v.getUint32(local + 22, true) !== unpacked)
    )
      throw Error('ZIP local size or checksum disagrees with its directory')
    entries.push({
      name,
      compressed,
      size: unpacked,
      crc: v.getUint32(at + 16, true),
      local,
      method,
      flags,
      ...(ignored ? { ignored } : {}),
    })
    at = next
  }
  if (at !== end) throw Error('Invalid ZIP directory length')
  const files = new Set(
    entries
      .filter((entry) => !entry.name.endsWith('/'))
      .map((entry) => entry.name.normalize('NFC').toLowerCase()),
  )
  const spellings = new Map<string, string>()
  for (const entry of entries) {
    const rawParts = entry.name.replace(/\/$/, '').split('/')
    const parts = rawParts.map((part) => part.normalize('NFC').toLowerCase())
    for (let i = 1; i <= parts.length; i++) {
      const key = parts.slice(0, i).join('/')
      const written = rawParts.slice(0, i).join('/')
      if (spellings.has(key) && spellings.get(key) !== written)
        throw Error('ZIP directory spellings collide')
      spellings.set(key, written)
    }
    for (let i = 1; i < parts.length; i++)
      if (files.has(parts.slice(0, i).join('/')))
        throw Error('ZIP file and directory paths collide')
    if (entry.name.endsWith('/') && files.has(parts.join('/')))
      throw Error('ZIP file and directory paths collide')
  }
  const spans = entries
    .map((entry) => {
      const body =
        entry.local + 30 + v.getUint16(entry.local + 26, true) + v.getUint16(entry.local + 28, true)
      return { from: entry.local, to: body + entry.compressed }
    })
    .sort((a, b) => a.from - b.from)
  if (spans.some((span, i) => i > 0 && span.from < (spans[i - 1]?.to ?? 0)))
    throw Error('Overlapping ZIP entries')
  const normalizedRoot = root.normalize('NFC').toLowerCase()
  if (!known.has(`${normalizedRoot}info.json`) || !known.has(`${normalizedRoot}text.koma`))
    throw Error('Missing Koma document metadata or source')
  return { entries, root }
}

const crcTable = Uint32Array.from({ length: 256 }, (_, byte) => {
  let value = byte
  for (let n = 0; n < 8; n++) value = (value >>> 1) ^ (-(value & 1) & 0xedb88320)
  return value >>> 0
})

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (const byte of bytes) crc = (crc >>> 8) ^ (crcTable[(crc ^ byte) & 0xff] ?? 0)
  return (crc ^ 0xffffffff) >>> 0
}

/** Only returns bounded in-memory files; never extracts onto the user's filesystem. */
export async function readKomaDoc(bytes: Uint8Array): Promise<{
  source: string
  assets: DocumentByteFile[]
  info: Record<string, unknown>
  /** The cover (KDOC-013), only when it is a PNG within its bounds. */
  preview?: Uint8Array
}> {
  const { entries: expected, root } = inspect(bytes)
  const { default: JSZip } = await import('jszip')
  const zip = await JSZip.loadAsync(bytes)
  const values = new Map<string, Uint8Array>()
  for (const entry of expected) {
    if (entry.name.endsWith('/') || entry.ignored) continue
    const file = zip.file(entry.name)
    if (!file) throw Error('ZIP entry missing')
    const read = new Promise<Uint8Array>((resolve, reject) => {
      // JSZip exposes this streaming API at runtime but omits it from its TypeScript declaration.
      const stream = (
        file as unknown as { internalStream(type: 'uint8array'): ByteStream }
      ).internalStream('uint8array')
      const chunks: Uint8Array[] = []
      let total = 0,
        done = false
      stream.on('data', (chunk: Uint8Array) => {
        if (done) return
        total += chunk.length
        if (total > entry.size) {
          done = true
          stream.pause()
          reject(Error('ZIP entry exceeds declared size'))
          return
        }
        chunks.push(chunk)
      })
      stream.on('error', (error: Error) => {
        if (!done) {
          done = true
          reject(error)
        }
      })
      stream.on('end', () => {
        if (done) return
        const result = new Uint8Array(total)
        let at = 0
        for (const chunk of chunks) {
          result.set(chunk, at)
          at += chunk.length
        }
        if (total !== entry.size || crc32(result) !== entry.crc)
          reject(Error('ZIP entry failed verification'))
        else resolve(result)
      })
      stream.resume()
    })
    const path = entry.name.slice(root.length)
    // A cover that fails to unpack is no cover; the package still opens (KDOC-013).
    const data = path === KOMADOC_PREVIEW ? await read.catch(() => undefined) : await read
    if (data) values.set(path, data)
  }
  const rawInfo = values.get('info.json'),
    rawSource = values.get('text.koma')
  if (!rawInfo || !rawSource) throw Error('Missing Koma document metadata or source')
  const info = parseKomaDocInfo(decoder.decode(rawInfo))
  const source = sourceDecoder.decode(rawSource)
  const assets = [...values]
    .filter(([path]) => path.startsWith('assets/'))
    .map(([path, data]) => ({ path, bytes: data }))
  // A cover that is not a small PNG is no cover: it never stops the package opening (KDOC-013).
  const preview = komaDocPreview(values.get(KOMADOC_PREVIEW))
  return { source, assets, info, ...(preview ? { preview } : {}) }
}

/** A picker must still inspect content; an extension alone never authorizes adoption. */
export async function openKomaDocFile(
  file: File,
): Promise<Awaited<ReturnType<typeof readKomaDoc>> & { original: Uint8Array }> {
  if (!/\.komadoc$/i.test(file.name)) throw Error('Not a .komadoc document')
  if (file.size > MAX_ARCHIVE_BYTES) throw Error('Invalid archive size')
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (bytes.length !== file.size) throw Error('Document changed while reading')
  return { ...(await readKomaDoc(bytes)), original: bytes }
}

/** Rewrite the source only after validating and comparing every retained package entry. */
export async function replaceKomaDocSource(bytes: Uint8Array, given: string): Promise<Uint8Array> {
  const before = await readKomaDoc(bytes)
  // Every package carries its theme (KDOC-011): a source naming a built-in one, or none, is
  // written with that theme frozen in beside it.
  const read = readText(given)
  const frozen = await withBuiltInThemeFrozen({
    text: read.text,
    syntax: 'koma',
    format: read.format,
  })
  const source = frozen.frozen ? writeText(frozen.snapshot.text, read.format) : given
  const held = new Set(before.assets.map((asset) => asset.path))
  const added = (frozen.snapshot.themeFiles ?? []).filter((file) => !held.has(file.path))
  assertKomaDocFonts([
    { path: 'text.koma', bytes: new TextEncoder().encode(source) },
    ...before.assets,
    ...added,
  ])
  if (before.source === source && !added.length) return new Uint8Array(bytes)
  const encoded = new TextEncoder().encode(source)
  if (encoded.length > MAX_SOURCE_BYTES || sourceDecoder.decode(encoded) !== source)
    throw Error('Replacement source cannot be represented losslessly')
  const { entries, root } = inspect(bytes)
  const { default: JSZip } = await import('jszip')
  const zip = await JSZip.loadAsync(bytes)
  const comments = new Map(Object.values(zip.files).map((entry) => [entry.name, entry.comment]))
  const archiveComment = (zip as unknown as { comment: string | null }).comment
  const prior = zip.file(`${root}text.koma`)
  const metadata = zip.file(`${root}info.json`)
  if (!prior || !metadata) throw Error('Missing Koma document metadata or source')
  const originalMetadata = await metadata.async('uint8array')
  zip.file(`${root}text.koma`, encoded, {
    createFolders: false,
    date: prior.date,
    comment: prior.comment,
    ...(prior.unixPermissions === null ? {} : { unixPermissions: prior.unixPermissions }),
    ...(prior.dosPermissions === null ? {} : { dosPermissions: prior.dosPermissions }),
  })
  for (const file of added) zip.file(`${root}${file.path}`, file.bytes, { createFolders: false })
  const result = await zip.generateAsync({ type: 'uint8array' })
  const names = (list: Entry[]) => list.map((entry) => entry.name).sort()
  const next = inspect(result)
  const expected = [...names(entries), ...added.map((file) => `${root}${file.path}`)].sort()
  if (JSON.stringify(expected) !== JSON.stringify(names(next.entries)))
    throw Error('Package entries changed during source replacement')
  const after = await readKomaDoc(result)
  const sameBytes = (a: Uint8Array, b: Uint8Array) =>
    a.length === b.length && a.every((byte, i) => byte === b[i])
  const retained = new Map(after.assets.map((asset) => [asset.path, asset.bytes]))
  if (
    after.source !== source ||
    before.assets.length + added.length !== after.assets.length ||
    added.some((file) => {
      const found = retained.get(file.path)
      return !found || !sameBytes(file.bytes, found)
    }) ||
    before.assets.some((asset) => {
      const found = retained.get(asset.path)
      return !found || !sameBytes(asset.bytes, found)
    })
  )
    throw Error('Package content changed during source replacement')
  const updatedZip = await JSZip.loadAsync(result)
  if (
    (updatedZip as unknown as { comment: string | null }).comment !== archiveComment ||
    [...comments].some(([name, comment]) => updatedZip.files[name]?.comment !== comment)
  )
    throw Error('Package comments changed during source replacement')
  const updatedMetadata = updatedZip.file(`${root}info.json`)
  if (!updatedMetadata || !sameBytes(originalMetadata, await updatedMetadata.async('uint8array')))
    throw Error('Package metadata changed during source replacement')
  return result
}
