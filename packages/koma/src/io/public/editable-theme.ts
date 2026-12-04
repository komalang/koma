import { collectThemePackage, themePackageReference } from '../../core/model/themes/theme-package'
import type { DocumentByteFile } from './document-files'
import { assertKomaDocFonts } from './komadoc-fonts'
import { readText } from './text-format'
import { createThemeSnapshot } from './theme-snapshot'

/** Analyze LF text, but retain exactly the admitted theme bytes for the editable copy. */
export function editableThemeClosure(reference: string, raw: ReadonlyMap<string, Uint8Array>) {
  const selected = themePackageReference(reference)
  const original = raw.get(selected.file)
  if (!original) throw Error('The theme.koma source is unavailable')
  const normalized = new Map(raw)
  normalized.set(
    selected.file,
    new Uint8Array(
      new TextEncoder().encode(
        readText(new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(original)).text,
      ),
    ),
  )
  assertKomaDocFonts([{ path: selected.file, bytes: normalized.get(selected.file) as Uint8Array }])
  const files = collectThemePackage(reference, { approvedRaw: normalized }).map((file) =>
    file.path === selected.file ? { ...file, bytes: new Uint8Array(original) } : file,
  )
  assertKomaDocFonts(files)
  return files
}

/** Reuse the immutable planner's portable path, collision and byte-budget validation. */
export async function prepareEditableTheme(
  reference: string,
  closure: readonly DocumentByteFile[],
) {
  const prepared = await createThemeSnapshot(reference, closure)
  const prefix = prepared.reference.slice(2, -'theme.koma'.length)
  return prepared.files.map((file) => ({ ...file, path: file.path.slice(prefix.length) }))
}
