import type { DocumentByteFile } from './document-files'
import { editableThemeClosure } from './editable-theme'

/**
 * An editable theme carried inside a `.komadoc` (FP-019): `assets/themes/<name>/theme.koma` with
 * its resources, edited in place, unlike a fixed `koma-snapshot-<digest>` copy. It is verified by
 * its closure (every resource it uses is there, nothing else, no fonts), not by a digest.
 */
const NAME = /^[a-z0-9][a-z0-9-]{0,63}$/

export function packageEditableThemeReference(reference: string): string | undefined {
  const match = /^(?:\.\/)?assets\/themes\/([^/]+)\/theme\.koma$/.exec(reference)
  const name = match?.[1]
  if (!name || !NAME.test(name) || /^koma-(?:snapshot|legacy)(?:-|$)/.test(name)) return undefined
  return `./assets/themes/${name}/theme.koma`
}

/** The root an editable package theme lives under, e.g. `assets/themes/report/`. */
export function packageEditableThemePrefix(reference: string): string {
  const canonical = packageEditableThemeReference(reference)
  if (!canonical) throw Error('Not an editable package theme reference')
  return canonical.slice(2, -'theme.koma'.length)
}

/** Exactly the closure of its theme.koma: nothing missing, nothing extra, no fonts. */
export function verifyPackageEditableTheme(
  reference: string,
  files: readonly DocumentByteFile[],
): void {
  const prefix = packageEditableThemePrefix(reference)
  const raw = new Map<string, Uint8Array>()
  for (const file of files) {
    if (!file.path.startsWith(prefix)) throw Error('Theme resource is outside its theme directory')
    if (raw.has(file.path)) throw Error('Theme resource paths collide')
    raw.set(file.path, file.bytes)
  }
  const closure = editableThemeClosure(`${prefix}theme.koma`, raw)
  const used = new Set(closure.map((file) => file.path))
  if (used.size !== raw.size || [...raw.keys()].some((path) => !used.has(path)))
    throw Error('The package theme carries resources it does not use')
}

/** A folder name under assets/themes/ that no existing path uses, from the theme's label. */
export function freePackageThemeFolder(label: string, taken: Iterable<string>): string {
  const used = new Set<string>()
  for (const path of taken) {
    const match = /^assets\/themes\/([^/]+)\//.exec(path.normalize('NFC').toLowerCase())
    if (match?.[1]) used.add(match[1])
  }
  const base =
    label
      .normalize('NFKD')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48)
      .replace(/^koma-(?=snapshot|legacy)/, '') || 'theme'
  for (let n = 1; n < 1000; n++) {
    const name = n === 1 ? base : `${base}-${n}`
    if (!used.has(name) && packageEditableThemeReference(`assets/themes/${name}/theme.koma`))
      return name
  }
  throw Error('No free theme folder name')
}
