import { applyChanges } from '../../core/lang/format'
import { setKomaSetting } from '../../core/lang/settings'
import { buildDeck } from '../../core/model/deck'
import { OFFICIAL_THEMES } from '../../core/model/themes/official-themes'
import { builtInTheme } from '../../core/model/themes/theme'
import { collectThemePackage, themePackageReference } from '../../core/model/themes/theme-package'
import type { DocumentSnapshot } from './document'
import type { DocumentByteFile } from './document-files'
import { writeKomaDoc } from './komadoc-write'
import { createThemeSnapshot, themeSnapshotReference, verifyThemeSnapshot } from './theme-snapshot'

/**
 * Build a new sharing copy without unrelated resources or the original's private metadata. A
 * `preview` that is a PNG within its bounds goes in as the cover (KDOC-013).
 */
export async function shareKomaDoc(
  snapshot: DocumentSnapshot,
  approved: readonly DocumentByteFile[] = [],
  preview?: Uint8Array,
): Promise<Uint8Array> {
  const deck = buildDeck(snapshot.text, undefined)
  const reference = deck.frontmatter.theme?.trim()
  // KDOC-011: a package always carries its theme. A built-in one, named or the default, goes
  // in frozen, so the package keeps its look whichever app or koma opens it.
  const builtIn = reference ? builtInTheme(reference) : deck.theme
  if (builtIn) {
    const path = `themes/${builtIn}/theme.koma`
    const change = setKomaSetting(snapshot.text, 'theme', `./${path}`)
    if (!change) throw Error('The theme setting cannot be safely relocated')
    return shareKomaDoc(
      { ...snapshot, text: applyChanges(snapshot.text, [change]) },
      [...approved, { path, bytes: new TextEncoder().encode(OFFICIAL_THEMES[builtIn]) }],
      preview,
    )
  }
  if (!deck.themeFolder) return writeKomaDoc(snapshot, approved, undefined, false, false, preview)
  if (!reference) throw Error('The theme reference is unavailable')
  const raw = new Map<string, Uint8Array>()
  for (const resource of [
    ...(snapshot.assets ?? []),
    ...(snapshot.themeFiles ?? []),
    ...approved,
  ]) {
    const prior = raw.get(resource.path)
    if (
      prior &&
      (prior.length !== resource.bytes.length ||
        !prior.every((byte, at) => byte === resource.bytes[at]))
    )
      throw Error('Theme and document resources disagree')
    raw.set(resource.path, new Uint8Array(resource.bytes))
  }
  const selection = themePackageReference(reference)
  const source = selection.file
  if (!raw.has(source)) throw Error('The referenced theme document is unavailable')
  const fixed = themeSnapshotReference(reference)
  let closure: DocumentByteFile[]
  if (fixed) {
    const prefix = fixed.slice(2, -'theme.koma'.length)
    const original = [...raw]
      .filter(([path]) => path.startsWith(prefix))
      .map(([path, bytes]) => ({ path, bytes }))
    const verified = await verifyThemeSnapshot(fixed, original)
    // A frozen digest covers the complete snapshot, including otherwise unused files.
    // Still inspect the referenced CSS closure for unsafe or missing dependencies.
    collectThemePackage(reference, {
      approvedRaw: new Map(verified.files.map((file) => [file.path, file.bytes])),
    })
    closure = [...verified.files]
  } else closure = collectThemePackage(reference, { approvedRaw: raw })
  const fixedTheme = await createThemeSnapshot(source, closure)
  const themeFiles = fixedTheme.files.map((file) => ({ ...file, path: `assets/${file.path}` }))
  const nextReference = fixedTheme.reference.replace('./themes/', 'assets/themes/')
  const change = setKomaSetting(snapshot.text, 'theme', nextReference)
  if (!change && reference !== nextReference)
    throw Error('The theme setting cannot be safely relocated')
  const text = change ? applyChanges(snapshot.text, [change]) : snapshot.text
  const themePaths = new Set(closure.map((file) => file.path))
  const other = approved.filter((file) => !themePaths.has(file.path))
  const packed: DocumentSnapshot = { ...snapshot, text, themeFiles }
  return writeKomaDoc(packed, other, undefined, false, true, preview)
}
