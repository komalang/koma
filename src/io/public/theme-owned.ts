import { assetPath, MAX_ASSET_BYTES, MAX_DOCUMENT_BYTES, MAX_SOURCE_BYTES } from './document-assets'
import type { DocumentByteFile } from './document-files'

/** An editable package theme root (FP-019): `assets/themes/<name>/`, never a reserved name. */
function editableRoot(path: string): RegExpExecArray | null {
  const match = /^(assets\/themes\/([a-z0-9][a-z0-9-]{0,63}))\/(.+)$/.exec(path)
  if (!match || /^koma-snapshot(?:-|$)/.test(match[2] ?? '')) return null
  // Same shape as the reserved roots: [whole, root, relative].
  const shaped = [match[0], match[1], match[3]] as unknown as RegExpExecArray
  return shaped
}

/** Validate persisted bytes without following paths; hash and dependencies are verified before use. */
export function validateOwnedTheme(files: readonly DocumentByteFile[] = []): void {
  if (files.length > 500) throw Error('Too many owned theme resources')
  let total = 0
  let root: string | undefined
  const paths = new Set<string>()
  const spellings = new Map<string, string>()
  for (const file of files) {
    assetPath(file.path)
    const match =
      /^((?:assets\/)?themes\/koma-snapshot-[a-f0-9]{64})\/(.+)$/.exec(file.path) ??
      editableRoot(file.path)
    if (!match?.[1] || (root !== undefined && root !== match[1]))
      throw Error('Invalid owned theme path')
    root = match[1]
    const relative = match[2] ?? ''
    if (relative.split('/').some((part) => part.startsWith('.') || part === 'node_modules'))
      throw Error('Invalid owned theme path')
    if (
      relative !== 'theme.koma' &&
      // The style sheets a theme.koma names in its `css:` (LANG-002).
      !/\.css$/i.test(relative) &&
      !/\.(png|jpe?g|gif|svg|webp|avif|woff2?|ttf|otf)$/i.test(relative)
    )
      throw Error('Unsupported owned theme resource')
    if (
      !(file.bytes instanceof Uint8Array) ||
      file.bytes.length > MAX_ASSET_BYTES ||
      (/\.(?:koma|css)$/.test(relative) && file.bytes.length > MAX_SOURCE_BYTES)
    )
      throw Error('Invalid owned theme bytes')
    if (/\.(?:koma|css)$/.test(relative))
      new TextDecoder('utf-8', { fatal: true }).decode(file.bytes)
    const key = file.path.normalize('NFC').toLowerCase()
    if (paths.has(key)) throw Error('Owned theme paths collide')
    paths.add(key)
    const parts = key.split('/'),
      raw = file.path.split('/')
    for (let i = 1; i <= parts.length; i++) {
      const segment = parts.slice(0, i).join('/'),
        spelling = raw.slice(0, i).join('/')
      if (spellings.has(segment) && spellings.get(segment) !== spelling)
        throw Error('Owned theme directory spellings collide')
      spellings.set(segment, spelling)
    }
    total += file.bytes.length
  }
  for (const path of paths) {
    const parts = path.split('/')
    for (let i = 1; i < parts.length; i++)
      if (paths.has(parts.slice(0, i).join('/')))
        throw Error('Owned theme file and directory paths collide')
  }
  if (total > MAX_DOCUMENT_BYTES || (files.length && (!root || !paths.has(`${root}/theme.koma`))))
    throw Error('Incomplete or oversized owned theme')
}
