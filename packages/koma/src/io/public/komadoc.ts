import { HELD_BACK } from '../../core/lang/core'
import { readDeckCss } from '../../core/lang/css/deck-css'
import { readWritten } from '../../core/lang/text'
import { text, walk } from '../../core/lang/tree'
import { isBuiltInTheme } from '../../core/model/themes/theme'
import { decodeCssFile } from './deck-css-files'
import type { DocumentSnapshot } from './document'
import { collectDocumentFiles, type DocumentByteFile } from './document-files'
import { withBuiltInThemeFrozen } from './komadoc-builtin-theme'
import { komaDocCssFileResources, komaDocCssResources } from './komadoc-css'
import { assertKomaDocFonts } from './komadoc-fonts'
import { copyKomaDocInfo, newKomaDocInfo, parseKomaDocInfo } from './komadoc-info'
import { KOMADOC_PREVIEW, komaDocPreview } from './komadoc-preview'
import { relocateKomaDoc } from './komadoc-relocate'
import { writeText } from './text-format'
import { packageEditableThemeReference, verifyPackageEditableTheme } from './theme-editable-package'
import { themeSnapshotReference, verifyThemeSnapshot } from './theme-snapshot'

export { openKomaDocFile, readKomaDoc } from './komadoc-archive'
export { KOMA_TEXT_TYPE } from './komadoc-info'

const ROOT = 'Content.textbundle/'
const sourceDecoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

/**
 * Exact source and approved resources only; caller must validate every reference and theme first.
 * `preview` becomes the package's cover when it is a PNG within its bounds, and is left out
 * otherwise (KDOC-013).
 */
export async function writeKomaDoc(
  written: DocumentSnapshot,
  approved: readonly DocumentByteFile[] = [],
  previousInfo?: Readonly<Record<string, unknown>>,
  keepUnreferenced = false,
  verifiedClosure = false,
  preview?: Uint8Array,
): Promise<Uint8Array> {
  // Every package carries its theme (KDOC-011): a built-in one goes in frozen.
  const { snapshot, frozen } = await withBuiltInThemeFrozen(written)
  const verifiedThemeClosure = verifiedClosure || frozen
  const metadata = previousInfo ? copyKomaDocInfo(previousInfo) : newKomaDocInfo()
  const info = JSON.stringify(metadata, null, 2)
  parseKomaDocInfo(info)
  if (snapshot.themeFiles?.length) {
    const reference = readWritten(snapshot.text).settings.theme
    if (!reference) throw Error('The package theme is not a canonical local snapshot')
    const editable = packageEditableThemeReference(reference)
    if (editable) verifyPackageEditableTheme(editable, snapshot.themeFiles)
    else if (themeSnapshotReference(reference)?.startsWith('./assets/'))
      await verifyThemeSnapshot(reference, snapshot.themeFiles)
    else throw Error('The package theme is not a canonical local snapshot')
  }
  const prepared = relocateKomaDoc(snapshot, approved, keepUnreferenced, verifiedThemeClosure)
  const files = await collectDocumentFiles(prepared.snapshot, 'text.koma', prepared.approved)
  assertKomaDocFonts(files)
  const sourceFile = files.find((file) => file.path === 'text.koma')
  const source = writeText(
    prepared.snapshot.text,
    prepared.snapshot.format ?? { ending: '\n', bom: false },
  )
  if (!sourceFile || sourceDecoder.decode(sourceFile.bytes) !== source)
    throw Error('Source contains characters that cannot be encoded losslessly as UTF-8')
  for (const file of files)
    if (sourceDecoder.decode(new TextEncoder().encode(file.path)) !== file.path)
      throw Error('A resource path cannot be encoded losslessly as UTF-8')
  if (files.some((file) => file.path !== 'text.koma' && !file.path.startsWith('assets/')))
    throw Error('A resource is not inside assets/')
  const available = new Set(files.map((file) => file.path))
  const used = new Set<string>()
  const parsed = readWritten(prepared.snapshot.text)
  if (parsed.findings.some((finding) => HELD_BACK.has(finding.code)))
    throw Error('Cannot verify dependencies in incomplete Koma source')
  const verifyResource = (reference: string, where = 'a resource reference') => {
    const path = reference.replace(/#page=\d+$/, '')
    if (!path.startsWith('assets/') || !available.has(path))
      throw Error(
        `A referenced resource is outside assets/ or missing: ${reference.trim() ? reference : `an empty path in ${where}`}`,
      )
    used.add(path)
  }
  const checkTheme = (theme: string | undefined) => {
    if (!theme || isBuiltInTheme(theme)) return
    if (
      (keepUnreferenced || verifiedThemeClosure) &&
      snapshot.themeFiles?.length &&
      (themeSnapshotReference(theme)?.startsWith('./assets/') ||
        packageEditableThemeReference(theme))
    )
      return
    throw Error('External theme dependencies are not yet supported')
  }
  checkTheme(parsed.settings.theme)
  if (verifiedThemeClosure) for (const file of snapshot.themeFiles ?? []) used.add(file.path)
  if (parsed.settings.logo && parsed.settings.logo !== 'none') verifyResource(parsed.settings.logo)
  for (const ref of komaDocCssResources(prepared.snapshot.text)) verifyResource(ref.path)
  // The style sheets `css:` names, and the pictures each uses (LANG-002).
  for (const piece of readDeckCss(prepared.snapshot.text).pieces) {
    if (piece.kind !== 'file') continue
    verifyResource(piece.path)
    const sheet = files.find((file) => file.path === piece.path)
    const css = sheet && decodeCssFile(new Uint8Array(sheet.bytes))
    if (css === undefined) throw Error(`A style sheet is not UTF-8 or too large: ${piece.path}`)
    for (const ref of komaDocCssFileResources(css)) verifyResource(ref.path)
  }
  walk(parsed.tree, (node) => {
    const name = text(node, 'name')
    const resource = node.head === 'img' || (node.head === 'container' && name === 'table')
    const theme = text(node, 'theme')
    if (theme) checkTheme(theme)
    const logo = text(node, 'logo')
    if (logo && logo !== 'none') verifyResource(logo)
    if (!resource) return undefined
    const reference = text(node, 'src')
    // A `[table]` without `src` wraps a Markdown table written in the source: no resource.
    if (node.head === 'container' && reference === undefined) return undefined
    verifyResource(reference ?? '', node.head === 'img' ? 'an image' : '[table]')
    return undefined
  })
  if (!keepUnreferenced && files.some((file) => file.path !== 'text.koma' && !used.has(file.path)))
    throw Error('An unreferenced asset cannot yet be included safely')
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()
  zip.file(`${ROOT}info.json`, info)
  const cover = komaDocPreview(preview)
  if (cover) zip.file(`${ROOT}${KOMADOC_PREVIEW}`, cover)
  for (const file of files) zip.file(`${ROOT}${file.path}`, file.bytes)
  if (!files.some((file) => file.path.startsWith('assets/'))) zip.folder(`${ROOT}assets`)
  return zip.generateAsync({ type: 'uint8array', compression: 'STORE' })
}
