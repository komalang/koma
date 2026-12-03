import { createHash } from 'node:crypto'
import { decodeCssFile } from '../io/public/deck-css-files'
import type { DocumentAsset } from '../io/public/document'
import {
  documentAssetType,
  MAX_DOCUMENT_ASSETS,
  MAX_DOCUMENT_BYTES,
} from '../io/public/document-assets'
import { documentPackageReferences } from '../io/public/document-package-references'
import { komaDocCssFileResources } from '../io/public/komadoc-css'
import { shareKomaDoc } from '../io/public/komadoc-share'
import { readText } from '../io/public/text-format'
import { localFiles } from './local-files'
import { collectLocalThemePackage } from './local-theme-package'

/** Prepare a sharing copy from bounded local reads; never writes originals or fetches URLs. */
export async function packageLocalDocument(
  file: string,
  source: string,
  expected: string,
  dist: string,
  /** The cover to write with it, when it is a valid one (KDOC-013). */
  preview?: Uint8Array,
): Promise<Uint8Array> {
  const files = await localFiles(file)
  const original = await files.read(files.name)
  const decoded = readText(
    new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(original.bytes),
  )
  if (original.version !== expected || decoded.text !== source)
    throw Error('Document changed during package collection')
  const { references, tables, styles, themeFolder } = documentPackageReferences(source)
  const theme = themeFolder
    ? await collectLocalThemePackage(file, dist, source, original.revision)
    : []
  // A resource that cannot be read is refused by its path as the deck wrote it, never by a
  // folder on the way to it or by no name at all.
  const named = async <T>(path: string, read: () => Promise<T>): Promise<T> => {
    try {
      return await read()
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      throw Error(
        `Missing or unsupported referenced resource: ${path.trim() ? path : 'an empty path'} (${reason})`,
      )
    }
  }
  const assets: DocumentAsset[] = []
  const versions = new Map<string, string>()
  // A style sheet's own pictures are found in its text, read as the package will hold it.
  const sheets = new Map<string, { bytes: Buffer; version: string }>()
  for (const path of styles) {
    const sheet = await named(path, () => files.readStyle(path))
    sheets.set(path, sheet)
    const text = decodeCssFile(new Uint8Array(sheet.bytes))
    if (text === undefined) throw Error('A style sheet is not UTF-8 or exceeds the size limit')
    for (const ref of komaDocCssFileResources(text)) references.push({ path: ref.path })
  }
  const paths = new Set([...references.map((ref) => ref.path), ...tables, ...styles])
  if (paths.size > MAX_DOCUMENT_ASSETS) throw Error('Too many document resources')
  let size = Buffer.byteLength(source) + theme.reduce((sum, item) => sum + item.bytes.length, 0)
  for (const path of paths) {
    const value =
      sheets.get(path) ??
      (await named(path, () => (tables.includes(path) ? files.readTable(path) : files.read(path))))
    size += value.bytes.length
    if (size > MAX_DOCUMENT_BYTES) throw Error('Document resources exceed the package size limit')
    assets.push({ path, bytes: new Uint8Array(value.bytes), mediaType: documentAssetType(path) })
    versions.set(path, value.version)
  }
  const data = await shareKomaDoc(
    { text: source, syntax: 'koma', format: decoded.format, assets },
    theme,
    preview,
  )
  for (const asset of [...assets, ...theme]) {
    const now =
      asset.path.endsWith('/theme.koma') || asset.path === 'theme.koma'
        ? await files.readTheme(asset.path)
        : styles.includes(asset.path)
          ? await files.readStyle(asset.path)
          : tables.includes(asset.path)
            ? await files.readTable(asset.path)
            : await files.read(asset.path)
    const version =
      versions.get(asset.path) ?? createHash('sha256').update(asset.bytes).digest('hex')
    if (now.version !== version) throw Error('A package dependency changed during collection')
  }
  if ((await files.read(files.name)).version !== expected)
    throw Error('Document changed during package collection')
  return data
}
