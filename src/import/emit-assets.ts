/**
 * The assets an emitted document carries (IO-012): each under `assets/` with a safe name, unique
 * regardless of case, and only those its pages name.
 */
import type { ImportedAsset, ImportedElement } from './ir'

function safeName(name: string): string {
  const base = name.slice(name.lastIndexOf('/') + 1).normalize('NFC')
  const cleaned = base
    .replace(/[^\p{L}\p{N}._-]+/gu, '-')
    .replace(/^[.-]+/, '')
    .slice(-96)
  return cleaned || 'asset'
}

/** Each asset's path under `assets/`, unique without regard to case. */
export function assetPaths(assets: readonly ImportedAsset[]): Map<string, string> {
  const taken = new Set<string>()
  const paths = new Map<string, string>()
  for (const asset of assets) {
    if (paths.has(asset.id)) continue
    const name = safeName(asset.name)
    const dot = name.lastIndexOf('.')
    const [stem, extension] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, '']
    let path = `assets/${name}`
    for (let n = 2; taken.has(path.toLowerCase()); n++) path = `assets/${stem}-${n}${extension}`
    taken.add(path.toLowerCase())
    paths.set(asset.id, path)
  }
  return paths
}

export function usedAssets(elements: readonly ImportedElement[], into: Set<string>): Set<string> {
  for (const element of elements) {
    if (element.kind === 'image') into.add(element.asset)
    else if (element.kind === 'box') usedAssets(element.elements, into)
    else if (element.kind === 'columns')
      for (const column of element.columns) usedAssets(column.elements, into)
  }
  return into
}
