import * as css from 'css-tree'
import { parseKomaCss } from '../../css/css-syntax'
import { readDeckCss } from '../../css/deck-css'
import { readKomaStyleSelectorList } from '../../css/style-selector'
import { readThemeDeclarations } from '../../css/theme-yaml'

/** A page style the format pane offers: the page class and the words shown for it (FP-020). */
export interface PageStyleChoice {
  name: string
  label: string
}

/** The classes `page.class` rules select in a deck's written CSS (`css:`), in written order. */
export function slideClassesIn(source: string): string[] {
  const found: string[] = []
  for (const piece of readDeckCss(source).pieces) {
    if (piece.kind !== 'inline') continue
    const body = piece.css
    let tree: css.CssNode
    try {
      tree = parseKomaCss(body, { positions: true })
    } catch {
      continue
    }
    css.walk(tree, (node) => {
      if (node.type !== 'Rule' || node.prelude.type !== 'SelectorList') return
      for (const selector of readKomaStyleSelectorList(css.generate(node.prelude)) ?? []) {
        const name =
          selector.tag === 'page' && !selector.id && !selector.part && selector.classes.length === 1
            ? selector.classes[0]
            : undefined
        if (name && !found.includes(name)) found.push(name)
      }
    })
  }
  return found
}

let themeRead: { source: string | undefined; labels: Record<string, string>; names: string[] } = {
  source: undefined,
  labels: {},
  names: [],
}

/**
 * The page style names and classes a theme declares, read once for each theme: a deck typed in
 * asks again with every letter, with the same theme (SRC-004).
 */
function themeStyles(themeSource: string | undefined) {
  if (themeSource !== themeRead.source)
    themeRead = {
      source: themeSource,
      labels: themeSource
        ? readThemeDeclarations(themeSource, { width: Number.NaN, height: Number.NaN }).pageStyles
        : {},
      names: themeSource ? slideClassesIn(themeSource) : [],
    }
  return themeRead
}

/**
 * The page styles a deck can choose (FP-020): the classes its theme's and its own CSS select with
 * `page.class`, the theme's first. Each is shown by the name the theme declares in
 * `pageStyles`, else by its class name. Nothing here reads or writes the page.
 */
export function pageStyleChoices(deckSource: string, themeSource?: string): PageStyleChoice[] {
  const theme = themeStyles(themeSource)
  const labels = theme.labels
  const names = [...theme.names, ...slideClassesIn(deckSource)]
  return [...new Set(names)].map((name) => ({ name, label: labels[name] ?? name }))
}

/** The display names a theme declares for its layouts in `layoutNames` (UI-011). */
export function layoutDisplayNames(themeSource?: string): Record<string, string> {
  return themeSource
    ? readThemeDeclarations(themeSource, { width: Number.NaN, height: Number.NaN }).layoutNames
    : Object.create(null)
}

/**
 * A layout identifier written as words when nothing names it (UI-011: no raw identifiers):
 * `two-column` becomes `Two column`.
 */
export function wordsForIdentifier(name: string): string {
  const words = name.split(/[-_]+/).filter(Boolean).join(' ')
  return words ? `${words[0]?.toUpperCase() ?? ''}${words.slice(1)}` : name
}
