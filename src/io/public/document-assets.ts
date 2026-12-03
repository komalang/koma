import { assetPath } from '../../core/model/resources/resource-path'

export { assetPath } from '../../core/model/resources/resource-path'

import type { DocumentAsset } from './document'

export const MAX_DOCUMENT_BYTES = 64 * 1024 * 1024
/** Maximum compressed `.komadoc` archive size (payload limit + up to 4 MiB ZIP framing/metadata). */
export const MAX_ARCHIVE_BYTES = MAX_DOCUMENT_BYTES + 4 * 1024 * 1024
export const MAX_DOCUMENT_ASSETS = 200
export const MAX_ASSET_BYTES = 16 * 1024 * 1024
export const MAX_SOURCE_BYTES = 2 * 1024 * 1024
const TYPES: Readonly<Record<string, string>> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  webp: 'image/webp',
  avif: 'image/avif',
}

export function assetType(path: string): string {
  assetPath(path)
  const type = TYPES[path.split('.').pop()?.toLowerCase() ?? '']
  if (!type) throw new Error('Only image resources are supported in a document package')
  return type
}

/** Owned table and style files are text, never image URLs or executable content. */
export function documentAssetType(path: string): string {
  assetPath(path)
  if (/\.csv$/i.test(path)) return 'text/csv'
  if (/\.tsv$/i.test(path)) return 'text/tab-separated-values'
  // A style sheet the deck's `css:` names (LANG-002).
  if (/\.css$/i.test(path)) return 'text/css'
  return assetType(path)
}

export function validateAssets(assets: readonly DocumentAsset[] = []): void {
  if (assets.length > MAX_DOCUMENT_ASSETS) throw new Error('Too many document images')
  const known = new Set<string>()
  let total = 0
  for (const asset of assets) {
    const type = documentAssetType(asset.path)
    const key = asset.path.normalize('NFC').toLowerCase()
    if (known.has(key)) throw new Error('Document asset paths collide')
    known.add(key)
    if (
      !(asset.bytes instanceof Uint8Array) ||
      asset.bytes.byteLength > MAX_ASSET_BYTES ||
      type !== asset.mediaType
    ) {
      throw new Error('Invalid or oversized document image')
    }
    total += asset.bytes.byteLength
  }
  if (total > MAX_DOCUMENT_BYTES) throw new Error('Document images exceed the size limit')
}

/** URLs belong to one displayed document; callers release them on replacement and cleanup. */
export function assetURLs(assets: readonly DocumentAsset[] = []): Map<string, string> {
  validateAssets(assets)
  return Object.assign(
    new Map(
      assets
        .filter(({ mediaType }) => !mediaType.startsWith('text/'))
        .map(({ path, bytes, mediaType }) => [
          path,
          URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: mediaType })),
        ]),
    ),
    { localOnly: true },
  )
}

export function releaseAssetURLs(urls: ReadonlyMap<string, string> | undefined): void {
  for (const url of urls?.values() ?? []) URL.revokeObjectURL(url)
}
