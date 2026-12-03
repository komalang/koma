/** Theme declarations describe tags and layout frames; sample elements are never definitions. */

import { HELD_BACK } from '../../core'
import { deckCssText, readDeckCss } from '../../css/deck-css'
import { THEME_DECORATIONS } from '../../css/theme-decorations'
import { readThemeGrids, THEME_GRID } from '../../css/theme-grid'
import type { MathFont } from '../../css/theme-settings'
import { readThemeDeclarations, themeDeclarationLines } from '../../css/theme-yaml'
import { scanLines } from '../../parser/lines'
import { SELECTOR } from '../../parser/tag'
import { readWritten } from '../../text'
import { attr, pages, text } from '../../tree'
import { THEME_FUNCTIONS } from '../charts/koma-curve'
import type { KomaTagDeclarations } from '../koma-tags'
import type { CustomKomaLayouts } from './koma-layouts'
import { THEME_PADDING, themePadding } from './page-padding'

const RESERVED = new Set(['box', 'col', 'row', 'notes'])
const nameOf = (name: string | undefined): name is string => {
  if (!name || RESERVED.has(name)) return false
  const selector = SELECTOR.exec(name)
  return selector?.[1] === name && !selector[2] && !selector[3]
}

/**
 * The style sheets in a theme folder's text files, by their path in the folder; none in its
 * `layouts/` folder, which is not read (THM-002).
 */
export const themeCssFiles = (text: ReadonlyMap<string, string>): Map<string, string> =>
  new Map([...text].filter(([path]) => /\.css$/i.test(path) && !path.startsWith('layouts/')))

/**
 * Read a theme without deriving definitions from its editable examples. Its CSS is its `css:`
 * setting, as a deck's is (LANG-002); `cssFiles` holds the style sheets it names, by their path in
 * the theme's folder.
 */
export function readKomaTheme(
  source: string,
  cssFiles?: ReadonlyMap<string, string>,
): {
  name?: string
  css: string
  komaLayouts: CustomKomaLayouts
  komaTags: KomaTagDeclarations
  mathFont?: MathFont
  /** The display names of its box styles (THM-008, THM-025). */
  boxStyles: { name: string; label: string }[]
  problems: string[]
} {
  const read = readWritten(source)
  const width = attr(read.tree, 'w')
  const height = attr(read.tree, 'h')
  const size = [width, height].map((value) => (value?.type === 'length' ? value.n : Number.NaN))
  const declarations = readThemeDeclarations(source, {
    width: size[0] ?? Number.NaN,
    height: size[1] ?? Number.NaN,
  })
  const lines = scanLines(source).lines
  const declarationLines = themeDeclarationLines(lines)
  const visibleFindings = read.findings.filter(
    (finding) =>
      // A note only informs: a form read until 0.1.0 (a figure or list written the old way, a
      // former public variable) draws the same, so nothing is left out (LANG-034, LANG-037,
      // LANG-040). It is said where the theme document itself is checked.
      finding.level !== 'note' &&
      !(
        declarationLines.has(finding.line ?? -1) &&
        (finding.code === 'unknown-setting' || finding.code === 'bad-setting-line')
      ),
  )
  const problems = visibleFindings.map(
    (finding) => `theme.koma: line ${finding.line ?? 1}: ${finding.code}`,
  )
  problems.push(...declarations.problems.map((problem) => `theme.koma: ${problem}`))
  for (const line of lines)
    if (line.kind === 'setting' && line.key === 'theme')
      problems.push(
        `theme.koma: line ${line.index + 1}: theme inheritance is not supported; theme setting is not applied`,
      )
  const all = pages(read.tree)
  const counts = new Map<string, number>()
  for (const page of all) {
    const name = text(page, 'layout')
    if (name) counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  const validSize =
    size.every((side) => Number.isFinite(side) && side > 0) &&
    !read.findings.some((finding) => finding.code === 'bad-size')
  if (!validSize) problems.push('theme.koma: page size must be finite and positive')
  const layouts: Record<
    string,
    Readonly<Record<string, readonly [number, number, number, number]>>
  > = Object.create(null)
  const decorations: Record<string, string> = Object.create(null)
  for (const [index, page] of all.entries()) {
    const at = `theme.koma: page ${index + 1}`
    const name = text(page, 'layout')
    if (!name) {
      problems.push(`${at}: page needs its own layout setting`)
      continue
    }
    if (!nameOf(name)) {
      problems.push(`${at}: invalid or reserved layout name "${name}"`)
      continue
    }
    if ((counts.get(name) ?? 0) > 1) {
      problems.push(`${at}: duplicate layout "${name}"`)
      continue
    }
    if (text(page, 'css') !== undefined)
      problems.push(`${at}: page CSS is not applied; put shared appearance in document CSS`)
    if (!declarations.declaredLayouts.includes(name)) {
      problems.push(`${at}: layout needs a sample element with a position and size`)
      continue
    }
    const broken = visibleFindings.some(
      (finding) =>
        HELD_BACK.has(finding.code) &&
        (finding.line ?? 1) >= (page.line ?? 1) &&
        (finding.line ?? 1) < (all[index + 1]?.line ?? Infinity),
    )
    const frames = declarations.layouts[name]
    if (validSize && !broken && frames) {
      layouts[name] = frames
      const drawn = declarations.decorations[name]
      // Each decoration as written, one after another, as the text of one page (THM-016).
      if (drawn?.length) decorations[name] = drawn.join('\n\n')
    }
  }
  if (Object.keys(decorations).length)
    (layouts as Record<string, unknown>)[THEME_DECORATIONS] = decorations
  const sheet = deckCssText(readDeckCss(source), cssFiles)
  // The theme's page padding is kept with its layouts, so whatever checks a deck by them sees it.
  const padding = validSize
    ? themePadding(sheet.css, { width: size[0] ?? 0, height: size[1] ?? 0 })
    : {}
  if (Object.keys(padding).length) layouts[THEME_PADDING] = padding
  // The layouts its CSS lays out as a grid, and the frames each places (THM-023).
  const grids = Object.fromEntries(
    Object.entries(readThemeGrids(sheet.css)).filter(([name]) => Object.hasOwn(layouts, name)),
  )
  if (Object.keys(grids).length) (layouts as Record<string, unknown>)[THEME_GRID] = grids
  // Its functions go with its layouts to whatever reads a deck by it (LANG-031).
  if (Object.keys(declarations.functions).length)
    (layouts as Record<string, unknown>)[THEME_FUNCTIONS] = declarations.functions
  for (const file of cssFiles ? sheet.missing : [])
    problems.push(`theme.koma: ${file.path}: the style sheet is unavailable`)
  return {
    ...(read.settings.title === undefined ? {} : { name: read.settings.title }),
    css: sheet.css,
    komaLayouts: layouts,
    komaTags: declarations.tags,
    boxStyles: declarations.boxStyles,
    ...(declarations.mathFont ? { mathFont: declarations.mathFont } : {}),
    problems,
  }
}
