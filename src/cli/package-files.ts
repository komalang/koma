import { basename } from 'node:path'
import { deckCssPath } from '../core/lang/css/deck-css'
import { csvPath } from '../core/model/resources/table-resources'
import { assetPath, MAX_ASSET_BYTES, MAX_DOCUMENT_BYTES } from '../io/public/document-assets'
import type { DocumentByteFile } from '../io/public/document-files'
import { resourceType } from './local-files'

/** A closed read-only view: package exports never consult the document's containing folder. */
export function packageFiles(file: string, assets: readonly DocumentByteFile[]) {
  const values = new Map<string, Buffer>()
  const portable = new Set<string>()
  let total = 0
  if (assets.length > 500) throw Error('Too many package resources')
  for (const asset of assets) {
    const path = assetPath(asset.path)
    const key = path.normalize('NFC').toLowerCase()
    if (!path.startsWith('assets/') || portable.has(key) || asset.bytes.length > MAX_ASSET_BYTES)
      throw Error('Invalid package resource')
    portable.add(key)
    total += asset.bytes.length
    if (total > MAX_DOCUMENT_BYTES) throw Error('Package resources exceed the size limit')
    values.set(path, Buffer.from(asset.bytes))
  }
  const get = (path: string) => {
    const value = values.get(path)
    if (!value)
      throw Object.assign(Error(`Package resource is unavailable: ${path}`), { code: 'ENOENT' })
    return { bytes: Buffer.from(value) }
  }
  return {
    name: basename(file),
    async read(path: string) {
      if (!resourceType(path)) throw Error(`Package resource is not available: ${path}`)
      return get(path)
    },
    async readTable(path: string) {
      if (csvPath(path) !== path) throw Error(`Package table is not available: ${path}`)
      return get(path)
    },
    async readStyle(path: string) {
      if (deckCssPath(path) !== path) throw Error(`Package style sheet is not available: ${path}`)
      return get(path)
    },
    async readTheme(path: string) {
      if (!path.endsWith('/theme.koma')) throw Error(`Package theme is not available: ${path}`)
      return get(path)
    },
    async list() {
      return [...values.keys()].filter((path) => resourceType(path)).sort()
    },
  }
}
