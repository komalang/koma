/**
 * The page's padding (LANG-008): the box inside it where what the page holds without x or y flows.
 * CSS sets it on the page, `page { padding: … }`, or on one layout's pages,
 * `@layout content { page { padding-top: … } }`; where no rule sets a side, it is the page kind's
 * `--koma-padding-block` (top, bottom) or `--koma-padding-inline` (left, right).
 *
 * The drawing takes it from the CSS itself; this reads the same rules without a browser, so the
 * layout check can tell where the flow stands (LANG-023). A length it cannot read without one, as
 * a `calc()`, leaves that side as the page kind's.
 */
import * as csstree from 'css-tree'
import { parseKomaCss } from '../../css/css-syntax'
import { readKomaStyleSelectorList } from '../../css/style-selector'
import type { DocumentType } from './page-size'

const PADDING_SIDES = ['top', 'right', 'bottom', 'left'] as const
export type PaddingSide = (typeof PADDING_SIDES)[number]
/** Each side in % of the page: top and bottom of its height, left and right of its width. */
export type Padding = readonly [top: number, right: number, bottom: number, left: number]

/** The custom property a page's padding side is drawn from (RND-001). */
export const pagePaddingProperty = (side: PaddingSide) => `--page-padding-${side}`

/** The page kind's own padding, in pixels, as the page's tokens give it. */
const KIND_PADDING: Readonly<Record<DocumentType, { block: number; inline: number }>> = {
  slide: { block: 96, inline: 120 },
  article: { block: 96, inline: 96 },
  poster: { block: 160, inline: 160 },
}

/** A value split at its top-level spaces: `0 5% calc(1px + 2px)` is three. */
function splitValue(value: string): string[] {
  const parts: string[] = []
  let depth = 0
  let from = 0
  for (let index = 0; index <= value.length; index++) {
    const char = value[index]
    if (char === '(') depth++
    else if (char === ')') depth = Math.max(0, depth - 1)
    else if (char === undefined || (/\s/.test(char) && depth === 0)) {
      const part = value.slice(from, index).trim()
      if (part) parts.push(part)
      from = index + 1
    }
  }
  return parts
}

/**
 * The sides a padding declaration sets, each with its value as written; undefined when the
 * property is not padding or its value has not one to four parts.
 */
export function paddingSides(property: string, value: string): [PaddingSide, string][] | undefined {
  const name = property.toLowerCase()
  const side = /^padding-(top|right|bottom|left)$/.exec(name)?.[1] as PaddingSide | undefined
  if (side) return [[side, value.trim()]]
  if (name !== 'padding') return undefined
  const [top, right = top, bottom = top, left = right, ...rest] = splitValue(value)
  if (top === undefined || rest.length || !right || !bottom || !left) return undefined
  return [
    ['top', top],
    ['right', right],
    ['bottom', bottom],
    ['left', left],
  ]
}

type Key = PaddingSide | 'block' | 'inline'
interface Rule {
  /** 1 `page`, 2 `page.class`, 3 `@layout name { page }`, 4 with a class: how CSS weighs them. */
  weight: number
  layout?: string
  className?: string
  important: boolean
  set: [Key, string][]
}

const VARIABLES: Readonly<Record<string, Key>> = {
  '--koma-padding-block': 'block',
  '--koma-padding-inline': 'inline',
}

/** The page's padding rules in a style sheet, in written order. */
function readRules(source: string): Rule[] {
  const rules: Rule[] = []
  let sheet: csstree.CssNode
  try {
    sheet = parseKomaCss(source, {
      parseValue: false,
      parseCustomProperty: false,
    })
  } catch {
    return rules
  }
  const take = (node: csstree.Rule, layout?: string) => {
    const selectors = readKomaStyleSelectorList(csstree.generate(node.prelude))
    if (!selectors) return
    const normal: [Key, string][] = []
    const important: [Key, string][] = []
    for (const child of node.block.children) {
      if (child.type !== 'Declaration') continue
      const value = csstree.generate(child.value)
      const into = child.important ? important : normal
      const variable = VARIABLES[child.property]
      if (variable) into.push([variable, value.trim()])
      else into.push(...(paddingSides(child.property, value) ?? []))
    }
    for (const selector of selectors) {
      if (selector.tag !== 'page' || selector.id || selector.part || selector.classes.length > 1)
        continue
      const className = selector.classes[0]
      const weight = (layout === undefined ? 1 : 3) + (className === undefined ? 0 : 1)
      const at = { weight, ...(layout ? { layout } : {}), ...(className ? { className } : {}) }
      if (normal.length) rules.push({ ...at, important: false, set: normal })
      if (important.length) rules.push({ ...at, important: true, set: important })
    }
  }
  if (sheet.type !== 'StyleSheet') return rules
  for (const node of sheet.children) {
    if (node.type === 'Rule') take(node)
    else if (
      node.type === 'Atrule' &&
      csstree.ident.decode(node.name).toLowerCase() === 'layout' &&
      node.prelude &&
      node.block
    ) {
      const layout = csstree.generate(node.prelude).trim()
      for (const child of node.block.children) if (child.type === 'Rule') take(child, layout)
    }
  }
  return rules
}

const known = new Map<string, Rule[]>()
/** The rules of a style sheet, read once while it is among the last ones asked about. */
function rulesOf(css: string): Rule[] {
  let rules = known.get(css)
  if (!rules) {
    rules = css.includes('padding') ? readRules(css) : []
    if (known.size > 64) known.delete(known.keys().next().value as string)
    known.set(css, rules)
  }
  return rules
}

/** A length in pixels, or undefined when it is not one without a browser. */
const pixels = (value: string) => {
  if (/^0(?:\.0*)?$/.test(value)) return 0
  const px = /^(-?\d*\.?\d+)px$/i.exec(value)
  return px ? Number(px[1]) : undefined
}

/** A side's value in % of the page's height (top, bottom) or width (left, right). */
function percent(
  value: string,
  side: PaddingSide,
  size: { width: number; height: number },
  own: { block: number; inline: number },
): number | undefined {
  const across = side === 'left' || side === 'right' ? size.width : size.height
  const share = /^(-?\d*\.?\d+)%$/.exec(value)
  if (share) return Number(share[1])
  const token = /^var\(\s*--koma-padding-(block|inline)\s*(?:,[^)]*)?\)$/i.exec(value)?.[1]
  const px = token ? own[token.toLowerCase() as 'block' | 'inline'] : pixels(value)
  return px === undefined || !(across > 0) ? undefined : (px / across) * 100
}

/** What decides a page's padding: its kind and size, layout, classes, and the CSS on it. */
export interface PagePaddingInput {
  kind: DocumentType
  size: { width: number; height: number }
  layout: string
  classes: readonly string[]
  /** The style sheets after the theme's, in the order they apply: the deck's, the page's. */
  sheets: readonly string[]
  /** The theme's padding as `themePadding` read it, which the sheets come after. */
  theme?: ThemePadding | undefined
}

/**
 * A theme's padding, read when the theme is (THM-011): what its `page` rules set, under `*`, and
 * what its `@layout name { page }` rules set, under the layout's name; -1 where a side is not
 * set, as no padding is negative.
 */
export type ThemePadding = Readonly<Record<string, Padding>>

/** Where a theme's padding is kept among its layouts; no layout can be named so (THM-011). */
export const THEME_PADDING = '@page-padding'

/**
 * Whether a key of a theme's layouts is something else the theme declares, carried with its
 * layouts (its page padding, its functions), rather than a layout: no layout name starts with `@`.
 */
export const isThemeDeclarationKey = (name: string) => name.startsWith('@')
/** A side a theme's padding does not set. */
const UNSET = -1

/** Read a theme's padding from its CSS, in % of its page (THM-011). */
export function themePadding(css: string, size: { width: number; height: number }): ThemePadding {
  const sides: Record<string, (number | undefined)[]> = Object.create(null)
  const own = KIND_PADDING.slide
  for (const rule of rulesOf(css)) {
    if (rule.className !== undefined) continue
    const layout = rule.layout ?? '*'
    sides[layout] ??= [undefined, undefined, undefined, undefined]
    const into = sides[layout]
    for (const [key, value] of rule.set) {
      // A token the theme sets is the default of the sides it sets nothing for.
      const at = key === 'block' ? [0, 2] : key === 'inline' ? [1, 3] : [PADDING_SIDES.indexOf(key)]
      for (const index of at) {
        const side = PADDING_SIDES[index] as PaddingSide
        const token = key === 'block' || key === 'inline'
        if (token && rule.set.some(([other]) => other === side)) continue
        const read = percent(value, side, size, own)
        if (read !== undefined) into[index] = read
      }
    }
  }
  const out: Record<string, Padding> = Object.create(null)
  for (const [name, values] of Object.entries(sides))
    if (values.some((value) => value !== undefined))
      out[name] = [values[0] ?? UNSET, values[1] ?? UNSET, values[2] ?? UNSET, values[3] ?? UNSET]
  return out
}

/** The page's padding as its CSS sets it (LANG-008). */
export function pagePadding(input: PagePaddingInput): Padding {
  const { size, layout, classes } = input
  const applies = input.sheets
    .flatMap(rulesOf)
    .filter(
      (rule) =>
        (rule.layout === undefined || rule.layout === layout) &&
        (rule.className === undefined || classes.includes(rule.className)),
    )
    .map((rule, order) => ({ rule, order }))
    .sort(
      (a, b) =>
        Number(a.rule.important) - Number(b.rule.important) ||
        a.rule.weight - b.rule.weight ||
        a.order - b.order,
    )
  const written = new Map<Key, string>()
  const preset = new Map<PaddingSide, number>()
  // The theme's sides are set before the sheets that follow it; a layout's over the page's.
  for (const layer of [input.theme?.['*'], input.theme?.[layout]])
    for (const [index, value] of (layer ?? []).entries())
      if (value !== UNSET) preset.set(PADDING_SIDES[index] as PaddingSide, value)
  const themeLayout = !!input.theme?.[layout]
  for (const { rule } of applies)
    for (const [key, value] of rule.set) {
      // A deck's `page` rule weighs less than the theme's `@layout` one.
      if (key !== 'block' && key !== 'inline' && themeLayout && rule.weight < 3) {
        const theirs = input.theme?.[layout]?.[PADDING_SIDES.indexOf(key)]
        if (theirs !== undefined && theirs !== UNSET) continue
      }
      written.set(key, value)
      if (key !== 'block' && key !== 'inline') preset.delete(key)
    }
  const own = { ...KIND_PADDING[input.kind] }
  for (const token of ['block', 'inline'] as const) {
    const px = pixels(written.get(token) ?? '')
    if (px !== undefined && written.has(token)) own[token] = px
  }
  const resolveSide = (side: PaddingSide): number => {
    const token = side === 'left' || side === 'right' ? 'inline' : 'block'
    const fallback = percent(`var(--koma-padding-${token})`, side, size, own) ?? 0
    const value = written.get(side)
    if (value === undefined) return preset.get(side) ?? fallback
    return percent(value, side, size, own) ?? preset.get(side) ?? fallback
  }
  return [resolveSide('top'), resolveSide('right'), resolveSide('bottom'), resolveSide('left')]
}

/** The box inside the padding, `[x, y, w, h]` in % of the page. */
export const paddingBox = ([top, right, bottom, left]: Padding) =>
  [left, top, 100 - left - right, 100 - top - bottom] as const
