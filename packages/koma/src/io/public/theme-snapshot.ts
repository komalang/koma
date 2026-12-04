import { assetPath, MAX_ASSET_BYTES, MAX_DOCUMENT_BYTES, MAX_SOURCE_BYTES } from './document-assets'
import { type DocumentByteFile, hashDocumentBytes } from './document-files'

export interface ThemeSnapshot {
  readonly digest: string
  readonly reference: string
  readonly files: readonly DocumentByteFile[]
}

const encoder = new TextEncoder()
const DOMAIN = encoder.encode('Koma theme snapshot\0v1\0')
const snapshotPrefix = (digest: string) => `themes/koma-snapshot-${digest}/`

/** Classify references without allowing malformed reserved paths to become live themes. */
export function themeSnapshotReference(reference: string): string | undefined {
  if (/^(?:\.\/)?(?:assets\/)?themes\/koma-snapshot-[a-f0-9]{64}\/theme\.koma$/.test(reference))
    return reference.startsWith('./') ? reference : `./${reference}`

  // These forms are used only to detect aliases, never to authorize or fix a path.
  let decoded = reference
  try {
    decoded = decodeURIComponent(reference)
  } catch {
    // An invalid escape elsewhere must not hide a percent-encoded reserved prefix.
    decoded = reference.replace(/(?:%[a-f0-9]{2})+/gi, (part) => {
      try {
        return decodeURIComponent(part)
      } catch {
        return part
      }
    })
  }
  const normalized = decoded.trim().replaceAll('\\', '/')
  const parts: string[] = []
  for (const part of normalized.split('/')) {
    if (!part || part === '.') continue
    if (part === '..') parts.pop()
    else parts.push(part)
  }
  const reserved = /(?:^|\/)themes\/+koma-snapshot(?:-|\/|[?#]|$)/i
  if (reserved.test(normalized) || reserved.test(parts.join('/')))
    throw Error('Invalid theme snapshot reference')
  return undefined
}

function themePrefix(reference: string): string {
  const path = reference.startsWith('./') ? reference.slice(2) : reference
  assetPath(path)
  if (path !== 'theme.koma' && !path.endsWith('/theme.koma'))
    throw Error('A snapshot requires an explicit theme.koma reference')
  return path.slice(0, -'theme.koma'.length)
}

function portablePath(path: string): string {
  assetPath(path)
  // UTF-8 replacement of lone surrogates would make distinct paths hash identically.
  if (new TextDecoder().decode(encoder.encode(path)) !== path)
    throw Error('Invalid Unicode in theme resource path')
  return path.normalize('NFC').toLowerCase()
}

/**
 * Plan an immutable copy of an already approved theme closure. No discovery, I/O or
 * source edits occur here; dependency completeness and CSS safety belong to the caller.
 * The v1 digest covers a domain, file count, and sorted relative UTF-8 paths/raw bytes,
 * each preceded by its unsigned 32-bit big-endian byte length. Source directories
 * are deliberately excluded. Changing this encoding requires a new domain version.
 */
export async function createThemeSnapshot(
  reference: string,
  approved: readonly DocumentByteFile[],
): Promise<ThemeSnapshot> {
  const prefix = themePrefix(reference)
  if (!approved.length || approved.length > 500) throw Error('Invalid theme resource count')
  const names = new Set<string>()
  const spellings = new Map<string, string>()
  let total = 0
  const planned = approved.map((file) => {
    portablePath(file.path)
    if (!file.path.startsWith(prefix)) throw Error('Theme resource is outside its theme directory')
    const path = file.path.slice(prefix.length)
    const key = portablePath(path)
    // Check the final portable destination before hashing or allocating copied resources.
    assetPath(`${snapshotPrefix('0'.repeat(64))}${path}`)
    if (names.has(key)) throw Error('Theme resource paths collide')
    names.add(key)
    if (!(file.bytes instanceof Uint8Array) || file.bytes.byteLength > MAX_ASSET_BYTES)
      throw Error('Invalid or oversized theme resource')
    if (path === 'theme.koma' && file.bytes.byteLength > MAX_SOURCE_BYTES)
      throw Error('Theme source exceeds the size limit')
    total += file.bytes.byteLength
    if (total > MAX_DOCUMENT_BYTES) throw Error('Theme snapshot exceeds the size limit')
    const parts = key.split('/'),
      raw = path.split('/')
    for (let i = 1; i <= parts.length; i++) {
      const segment = parts.slice(0, i).join('/'),
        spelling = raw.slice(0, i).join('/')
      if (spellings.has(segment) && spellings.get(segment) !== spelling)
        throw Error('Theme directory spellings collide')
      spellings.set(segment, spelling)
    }
    return { path, bytes: file.bytes }
  })
  if (!planned.some((file) => file.path === 'theme.koma'))
    throw Error('The theme.koma source is missing')
  for (const { path } of planned) {
    const parts = portablePath(path).split('/')
    for (let i = 1; i < parts.length; i++)
      if (names.has(parts.slice(0, i).join('/')))
        throw Error('Theme file and directory paths collide')
  }
  // Capture all inputs before the first await, including callers' mutable byte arrays.
  const files = planned
    .map(({ path, bytes }) => ({ path, bytes: new Uint8Array(bytes) }))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
  const encoded = files.map((file) => ({ ...file, name: encoder.encode(file.path) }))
  const payload = new Uint8Array(
    DOMAIN.length + 4 + total + encoded.reduce((sum, file) => sum + 8 + file.name.length, 0),
  )
  payload.set(DOMAIN)
  let offset = DOMAIN.length
  const view = new DataView(payload.buffer)
  const length = (value: number) => {
    view.setUint32(offset, value, false)
    offset += 4
  }
  length(files.length)
  for (const { name, bytes } of encoded) {
    length(name.length)
    payload.set(name, offset)
    offset += name.length
    length(bytes.length)
    payload.set(bytes, offset)
    offset += bytes.length
  }
  const digest = await hashDocumentBytes(payload)
  const destination = snapshotPrefix(digest)
  return {
    digest,
    reference: `./${destination}theme.koma`,
    files: files.map(({ path, bytes }) => ({ path: `${destination}${path}`, bytes })),
  }
}

/** Verify exactly the supplied closure against its reserved, full-digest reference. */
export async function verifyThemeSnapshot(
  reference: string,
  files: readonly DocumentByteFile[],
): Promise<ThemeSnapshot> {
  const canonical = themeSnapshotReference(reference)
  if (!canonical) throw Error('Invalid theme snapshot reference')
  const snapshot = await createThemeSnapshot(canonical, files)
  const packaged = canonical.startsWith('./assets/')
  const expected = packaged ? canonical.replace('./assets/', './') : canonical
  if (snapshot.reference !== expected)
    throw Error('Theme snapshot digest does not match its contents')
  return packaged
    ? {
        ...snapshot,
        reference: canonical,
        files: snapshot.files.map((file) => ({ ...file, path: `assets/${file.path}` })),
      }
    : snapshot
}
