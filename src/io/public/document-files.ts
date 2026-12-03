import type { DocumentSnapshot } from './document'
import {
  assetPath,
  MAX_ASSET_BYTES,
  MAX_DOCUMENT_BYTES,
  MAX_SOURCE_BYTES,
  validateAssets,
} from './document-assets'
import { readText, writeText } from './text-format'

/** Owned immutable copies used by both a folder materialization and a portable archive. */
export interface DocumentByteFile {
  readonly path: string
  readonly bytes: Uint8Array
}
export interface DocumentFile extends DocumentByteFile {
  readonly sha256: string
}

export async function hashDocumentBytes(bytes: Uint8Array): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes))
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** Never fetches paths or discovers files; the caller supplies the complete approved resources. */
export async function collectDocumentFiles(
  snapshot: DocumentSnapshot,
  sourceName = 'main.koma',
  approved: readonly DocumentByteFile[] = [],
  exactSource?: Uint8Array,
): Promise<readonly DocumentFile[]> {
  if (!/^[^/\\:<>"|?*]+\.koma$/i.test(sourceName) || sourceName.startsWith('.'))
    throw new Error('Invalid package source name')
  assetPath(sourceName)
  if (snapshot.assetProblem) throw new Error(snapshot.assetProblem)
  if (snapshot.syntax !== 'koma') throw new Error('Document packages require Koma source')
  validateAssets(snapshot.assets)
  if (approved.length > 500) throw new Error('Too many approved document resources')
  for (const file of approved) {
    assetPath(file.path)
    if (!(file.bytes instanceof Uint8Array) || file.bytes.byteLength > MAX_ASSET_BYTES)
      throw new Error('Invalid or oversized approved document resource')
  }
  // Copy all bytes before the first await, so later edits cannot mutate this collection.
  let source: Uint8Array
  if (exactSource !== undefined) {
    source = new Uint8Array(exactSource)
    const decoded = readText(
      new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(source),
    )
    const format = snapshot.format ?? { ending: '\n', bom: false }
    if (
      decoded.text !== snapshot.text ||
      decoded.format.bom !== format.bom ||
      decoded.format.ending !== format.ending
    )
      throw Error('Exact source bytes disagree with the document snapshot')
  } else
    source = new TextEncoder().encode(
      writeText(snapshot.text, snapshot.format ?? { ending: '\n', bom: false }),
    )
  const files = [
    { path: sourceName, bytes: source },
    ...(snapshot.assets ?? []).map(({ path, bytes }) => ({ path, bytes: new Uint8Array(bytes) })),
    ...approved.map(({ path, bytes }) => ({ path, bytes: new Uint8Array(bytes) })),
  ]
  const names = new Set(files.map(({ path }) => path.normalize('NFC').toLowerCase()))
  if (names.size !== files.length) throw new Error('Document file paths collide')
  const spelling = new Map<string, string>()
  for (const { path } of files) {
    const parts = path.normalize('NFC').toLowerCase().split('/')
    const raw = path.split('/')
    for (let i = 1; i <= parts.length; i++) {
      const key = parts.slice(0, i).join('/'),
        written = raw.slice(0, i).join('/')
      if (spelling.has(key) && spelling.get(key) !== written)
        throw new Error('Document directory spellings collide')
      spelling.set(key, written)
    }
    for (let i = 1; i < parts.length; i++)
      if (names.has(parts.slice(0, i).join('/')))
        throw new Error('Document file and directory paths collide')
  }
  if (
    source.byteLength > MAX_SOURCE_BYTES ||
    files.reduce((sum, file) => sum + file.bytes.byteLength, 0) > MAX_DOCUMENT_BYTES
  )
    throw new Error('Document exceeds the package size limit')
  return Promise.all(
    files.map(async (file) => ({ ...file, sha256: await hashDocumentBytes(file.bytes) })),
  )
}
