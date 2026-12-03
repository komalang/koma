import { applyChanges } from '../../core/lang/format'
import { setKomaSetting } from '../../core/lang/settings'
import { readWritten } from '../../core/lang/text'
import { OFFICIAL_THEMES } from '../../core/model/themes/official-themes'
import { builtInTheme, DEFAULT_THEME } from '../../core/model/themes/theme'
import type { DocumentSnapshot } from './document'
import { createThemeSnapshot } from './theme-snapshot'

/**
 * KDOC-011: a package always carries its theme. A deck on a built-in theme, named or the
 * default, is written with that theme's content frozen inside (`assets/themes/koma-snapshot-…`)
 * and `theme:` pointing at it, so the package keeps its look whichever app or koma opens it.
 * Returns the snapshot unchanged when its theme is already a folder or a package theme.
 */
export async function withBuiltInThemeFrozen(
  snapshot: DocumentSnapshot,
): Promise<{ snapshot: DocumentSnapshot; frozen: boolean }> {
  if (snapshot.themeFiles?.length) return { snapshot, frozen: false }
  const named = readWritten(snapshot.text).settings.theme?.trim()
  const theme = named ? builtInTheme(named) : DEFAULT_THEME
  if (!theme) return { snapshot, frozen: false }
  const source = `themes/${theme}/theme.koma`
  const fixed = await createThemeSnapshot(source, [
    // Copied into this realm's Uint8Array: an encoder may hand back another realm's.
    { path: source, bytes: Uint8Array.from(new TextEncoder().encode(OFFICIAL_THEMES[theme])) },
  ])
  const reference = fixed.reference.replace('./themes/', 'assets/themes/')
  const change = setKomaSetting(snapshot.text, 'theme', reference)
  if (!change) throw Error('The theme setting cannot be safely relocated')
  return {
    snapshot: {
      ...snapshot,
      text: applyChanges(snapshot.text, [change]),
      themeFiles: fixed.files.map((file) => ({ ...file, path: `assets/${file.path}` })),
    },
    frozen: true,
  }
}
