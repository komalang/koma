import type { DocumentSettings } from '../frontmatter'

/** The themes that come with KomaDocs, by name; `default` is the default (THM-003). */
export const BUILT_IN_THEMES = ['default', 'talk', 'report'] as const

export type BuiltInTheme = (typeof BUILT_IN_THEMES)[number]

/** The theme a deck that names none is drawn with (THM-003). */
export const DEFAULT_THEME: BuiltInTheme = 'default'

/**
 * The built-in themes `koma` leaves to KomaDocs: those that name a text font `koma` does not carry
 * (THM-013). Adding or removing a shipped theme is a change to this short list alone.
 */
const KOMADOCS_ONLY_THEMES: readonly BuiltInTheme[] = []

/**
 * The themes the `koma` command ships (ADR language-boundary), and KomaDocs takes them and adds
 * its own. A built-in theme is shipped when it draws its text with the fonts `koma` carries
 * (sans and mono) and generic families only; a test holds the list to that.
 */
export const SHIPPED_THEMES: readonly BuiltInTheme[] = BUILT_IN_THEMES.filter(
  (theme) => !KOMADOCS_ONLY_THEMES.includes(theme),
)

/** A built-in theme by name (THM-003). */
export function builtInTheme(name: string): BuiltInTheme | undefined {
  const canonical = name.trim()
  return BUILT_IN_THEMES.find((theme) => theme === canonical)
}

export const isBuiltInTheme = (name: string): boolean => builtInTheme(name) !== undefined

/**
 * The theme the frontmatter's `theme` names (THM-003): a built-in theme, or
 * a folder next to the deck by its relative path, which is drawn with the
 * default until the folder is read. A name that is not built in, a path
 * that leaves the deck's folder, or a URL, which cannot be used yet, is
 * reported and the default is used.
 */
export function themeOf(frontmatter: DocumentSettings): { theme: BuiltInTheme; folder?: string } {
  const name = frontmatter.theme?.trim()
  const fallback = { theme: DEFAULT_THEME }
  if (name === undefined || name === '') return fallback
  const builtIn = builtInTheme(name)
  if (builtIn) return { theme: builtIn }
  if (/^[a-z][a-z0-9+.-]*:/i.test(name)) {
    frontmatter.problems.push(`theme "${name}" is at a URL, which cannot be used yet`)
    return fallback
  }
  if (!/[/\\]/.test(name)) {
    frontmatter.problems.push(`theme "${name}" is not a built-in theme`)
    return fallback
  }
  const parts = name.split(/[/\\]/).filter((part) => part !== '' && part !== '.')
  if (/^[/\\]/.test(name) || parts.includes('..') || parts.length === 0) {
    frontmatter.problems.push(`theme "${name}" is not in the deck's folder`)
    return fallback
  }
  return { ...fallback, folder: parts.join('/') }
}
