import { expect, test } from 'vitest'
import { readKomaTheme } from '../../lang/semantics/pages/koma-theme'
import { buildDeck } from '../deck'
import { SHIPPED_TEXT_FONT_ROLES, TEXT_FONT_FAMILIES } from '../text-font-roles'
import { OFFICIAL_THEMES, shippedThemeSource } from './official-themes'
import { BUILT_IN_THEMES, DEFAULT_THEME, SHIPPED_THEMES } from './theme'

test('THM-003: the command ships the themes one list names, the default among them', () => {
  expect(SHIPPED_THEMES).toContain(DEFAULT_THEME)
  expect(new Set(SHIPPED_THEMES).size).toBe(SHIPPED_THEMES.length)
  // KomaDocs takes the list and adds its own; every shipped theme has its source.
  for (const theme of SHIPPED_THEMES) {
    expect(BUILT_IN_THEMES).toContain(theme)
    expect(OFFICIAL_THEMES[theme]).toMatch(/\S/)
  }
})

/**
 * The family each font declaration of a theme's CSS (`font-family`, `--koma-font-family`) asks
 * for first, lower-cased: the theme's choice. The names after it are fallbacks (THM-013).
 */
function familiesIn(source: string): string[] {
  const css = readKomaTheme(source).css
  return [...css.matchAll(/font-family\s*:\s*([^;}]+)/gi)].flatMap((match) => {
    const first = (match[1] ?? '')
      .split(',')[0]
      ?.trim()
      .replace(/^["']|["']$/g, '')
    return first ? [first.toLowerCase()] : []
  })
}

const GENERIC = new Set(['serif', 'sans-serif', 'monospace', 'system-ui', 'ui-monospace'])

test('THM-003, THM-013: a built-in theme is shipped exactly when koma carries every font it names', () => {
  const carried = new Set(
    SHIPPED_TEXT_FONT_ROLES.map((role) => TEXT_FONT_FAMILIES[role].toLowerCase()),
  )
  for (const theme of BUILT_IN_THEMES) {
    // A theme that names any family koma does not carry (the serif face, or a font of the
    // computer's) cannot be drawn alike everywhere, so it stays with KomaDocs.
    const own = familiesIn(OFFICIAL_THEMES[theme]).filter((family) => !GENERIC.has(family))
    const drawable = own.every((family) => carried.has(family))
    expect((SHIPPED_THEMES as readonly string[]).includes(theme), theme).toBe(drawable)
  }
})

test('THM-003: default and no theme at all draw the default theme while unknown names fail cleanly', () => {
  const source = (name?: string) =>
    `${name === undefined ? '' : `===\ntheme: ${name}\n===\n\n`}[title: Example]\n`
  const decks = [source('default'), source()].map((text) => buildDeck(text))
  for (const deck of decks) expect(deck.theme).toBe('default')
  expect(DEFAULT_THEME).toBe('default')
  // The written reference is kept; only the reader's choice of theme is the same.
  expect(decks.map((deck) => deck.frontmatter.theme)).toEqual(['default', undefined])
  for (const name of ['standard', 'plain']) {
    expect(shippedThemeSource(name)).toBeUndefined()
    const deck = buildDeck(source(name))
    expect(deck.theme).toBe('default')
    expect(deck.frontmatter.problems.some((problem) => problem.includes(name))).toBe(true)
  }
  const folder = buildDeck(source('./themes/plain/theme.koma'))
  expect(folder.themeFolder).toBe('themes/plain/theme.koma')
})
