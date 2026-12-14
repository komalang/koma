import * as css from 'css-tree'
import { parseKomaCss } from '../../css/css-syntax'
import { readDeckCss } from '../../css/deck-css'
import { readKomaStyleSelectorList } from '../../css/style-selector'
import { readThemeDeclarations } from '../../css/theme-yaml'
import { TABLE_STYLES } from '../tables/table-styles'

/** A page style the format pane offers: the page class and the words shown for it (FP-020). */
export interface PageStyleChoice {
  name: string
  label: string
}

/** The classes `page.class` rules select in a deck's written CSS (`css:`), in written order. */
export function slideClassesIn(source: string): string[] {
  return tagClassesIn(source, 'page')
}

/**
 * The classes a deck's written CSS (`css:`) gives the elements named `tag`, in written order: each
 * rule whose selector is that name and one class, with no id and no part (`box.highlight`,
 * `callout.tip`). A rule that selects more, or another name, gives none (FP-034, FP-020).
 */
export function tagClassesIn(source: string, tag: string): string[] {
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
          selector.tag === tag && !selector.id && !selector.part && selector.classes.length === 1
            ? selector.classes[0]
            : undefined
        if (name && !found.includes(name)) found.push(name)
      }
    })
  }
  return found
}

/**
 * Classes with a control of their own, never offered as an element's own class (FP-034): the
 * looks every theme draws (THM-008), the table styles (TBL-008), the colour roles (THM-026) and the
 * renderer's own `koma-` names.
 */
const OWN_CONTROL = new Set([
  'outline',
  'card',
  'tint',
  'bar',
  'fill',
  ...TABLE_STYLES,
  'primary',
  'secondary',
])

/**
 * The classes Properties offers for an element named `tag` (FP-034): those the theme's CSS and
 * then the deck's own give that name with `tag.class`, without the classes with a control of their
 * own and the styles the theme declares (`styles`), which its tiles offer. Nothing is read or
 * written in the element.
 */
export function elementClassChoices(
  deckSource: string,
  themeSource: string | undefined,
  tag: string,
  styles: readonly string[] = [],
): string[] {
  const theme = themeSource ? themeTagClasses(themeSource, tag) : []
  return [...new Set([...theme, ...tagClassesIn(deckSource, tag)])].filter(
    (name) => !OWN_CONTROL.has(name) && !name.startsWith('koma-') && !styles.includes(name),
  )
}

const themeTags = new Map<string, string[]>()
let themeTagsOf: string | undefined

/** A theme's `tag.class` classes, read once for each theme and name. */
function themeTagClasses(themeSource: string, tag: string): string[] {
  if (themeTagsOf !== themeSource) {
    themeTags.clear()
    themeTagsOf = themeSource
  }
  const known = themeTags.get(tag)
  if (known) return known
  const found = tagClassesIn(themeSource, tag)
  themeTags.set(tag, found)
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
