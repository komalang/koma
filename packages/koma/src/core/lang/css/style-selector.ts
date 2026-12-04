/** CSS selectors target authored Koma elements, not the rendering engine's DOM. */
import * as css from 'css-tree'

export interface KomaStyleSelector {
  tag?: string
  id?: string
  classes: string[]
  /**
   * A Markdown part inside Koma elements (LANG-038), by its HTML name: one name, or the names an
   * `:is()` lists. With a tag, id or class, the part inside the elements those select
   * (`box.soft p`); alone, the part inside any element (`p`).
   */
  part?: string[]
  /** The part right before `part` (`p + ul`): the two are parts only, with no element. */
  previous?: string[]
}

/** The Markdown parts a Koma selector names inside an element (LANG-038). */
const MARKDOWN_PARTS: readonly string[] = ['p', 'li', 'h3', 'img', 'th', 'td']

/** The lists, which a selector names only beside `+` (written alone or in `:is()`), between paragraphs. */
const LISTS: readonly string[] = ['ul', 'ol', 'dl']

const IDENT = /^[\p{L}\p{N}_-]+$/u

/** The escaped separator belongs to an identifier; an unescaped one is a namespace. */
function hasNamespace(raw: string): boolean {
  for (let index = 0; index < raw.length; index++) {
    if (raw[index] === '\\') index++
    else if (raw[index] === '|') return true
  }
  return false
}

export function readKomaStyleSelector(input: string): KomaStyleSelector | undefined {
  let parsed: css.Selector
  try {
    parsed = css.parse(input.trim(), { context: 'selector' }) as css.Selector
  } catch {
    return undefined
  }
  const result: KomaStyleSelector = { classes: [] }
  let first = true
  for (const part of parsed.children) {
    if (part.type === 'TypeSelector' && first) {
      if (hasNamespace(part.name)) return undefined
      const name = css.ident.decode(part.name)
      if (name !== '*') result.tag = name
    } else if (part.type === 'IdSelector' && !result.id) {
      const name = css.ident.decode(part.name)
      if (!IDENT.test(name)) return undefined
      result.id = name
    } else if (part.type === 'ClassSelector') {
      const name = css.ident.decode(part.name)
      if (!IDENT.test(name)) return undefined
      result.classes.push(name)
    } else return undefined
    first = false
  }
  return first ? undefined : result
}

/** One part as written: a name, or `:is()` listing names only. Lists only where `lists` allows. */
function readPart(node: css.CssNode | undefined, lists: boolean): string[] | undefined {
  // A list is a part only beside `+`, written alone or in `:is()` (LANG-038).
  const allowed = (name: string) => MARKDOWN_PARTS.includes(name) || (lists && LISTS.includes(name))
  if (node?.type === 'TypeSelector') {
    if (hasNamespace(node.name)) return undefined
    const name = css.ident.decode(node.name).toLowerCase()
    return allowed(name) ? [name] : undefined
  }
  if (
    node?.type !== 'PseudoClassSelector' ||
    node.name.toLowerCase() !== 'is' ||
    node.children?.first?.type !== 'SelectorList'
  )
    return undefined
  const names: string[] = []
  for (const member of (node.children.first as css.SelectorList).children) {
    const only = member.type === 'Selector' ? member.children.first : undefined
    if (member.type !== 'Selector' || member.children.size !== 1 || only?.type !== 'TypeSelector')
      return undefined
    if (hasNamespace(only.name)) return undefined
    const name = css.ident.decode(only.name).toLowerCase()
    if (!allowed(name)) return undefined
    names.push(name)
  }
  return names.length ? names : undefined
}

/**
 * A Koma selector (LANG-020, LANG-038): an element's compound (`box.soft`); an element's compound,
 * a space and a part (`box.soft p`); a part alone (`p`); or a part, `+` and a part (`p + ul`). A
 * part takes no id, class, pseudo-class or attribute; `>`, `~` and anything after a part is not one.
 */
function readKomaComplexSelector(input: string): KomaStyleSelector | undefined {
  let parsed: css.Selector
  try {
    parsed = css.parse(input.trim(), { context: 'selector' }) as css.Selector
  } catch {
    return undefined
  }
  const pieces: css.CssNode[][] = [[]]
  const joins: string[] = []
  for (const node of parsed.children) {
    if (node.type === 'Combinator') {
      joins.push(node.name)
      pieces.push([])
    } else pieces.at(-1)?.push(node)
  }
  if (pieces.some((piece) => piece.length === 0)) return undefined
  const single = (piece: css.CssNode[] | undefined, lists: boolean) =>
    piece?.length === 1 ? readPart(piece[0], lists) : undefined
  if (joins.length === 0) {
    const part = single(pieces[0], false)
    if (part) return { classes: [], part }
    // `p.x`, `li#y`: a part takes nothing more.
    const first = pieces[0]?.[0]
    if (
      first?.type === 'TypeSelector' &&
      MARKDOWN_PARTS.concat(LISTS).includes(css.ident.decode(first.name).toLowerCase())
    )
      return undefined
    return readKomaStyleSelector(input)
  }
  if (joins.length !== 1) return undefined
  if (joins[0] === '+') {
    const previous = single(pieces[0], true)
    const part = single(pieces[1], true)
    return previous && part ? { classes: [], part, previous } : undefined
  }
  if (joins[0] !== ' ') return undefined
  const part = single(pieces[1], false)
  const element = readKomaStyleSelector(
    css.generate({
      type: 'Selector',
      children: new css.List<css.CssNode>().fromArray(pieces[0] ?? []),
    } as css.Selector),
  )
  if (!part || !element) return undefined
  // An element written after a part, or a part as the element (`p p`), is not one.
  if (element.tag && MARKDOWN_PARTS.concat(LISTS).includes(element.tag.toLowerCase()))
    return undefined
  return { ...element, part }
}

/**
 * The HTML names Markdown draws inside Koma elements (LANG-038). A selector naming one in a form
 * that selects nothing (`ul { … }`, `box > li`, `strong`) is said, never left to apply quietly to
 * no element; `code`, `table`, `caption` and `figcaption` name Koma elements and are not here.
 */
const MARKDOWN_HTML_NAMES: readonly string[] = [
  ...MARKDOWN_PARTS,
  ...LISTS,
  ...'dt dd blockquote strong em a pre h1 h2 h4 h5 h6 tr'.split(' '),
]

/**
 * The Markdown name a selector writes in a form that selects nothing (LANG-038), or undefined
 * when it names none or is one of the forms that select a part.
 */
export function unmatchedPartName(selector: string): string | undefined {
  let parsed: css.CssNode
  try {
    parsed = css.parse(selector.trim(), { context: 'selector' })
  } catch {
    return undefined
  }
  let named: string | undefined
  css.walk(parsed, (node) => {
    if (named === undefined && node.type === 'TypeSelector') {
      const name = css.ident.decode(node.name).toLowerCase()
      if (MARKDOWN_HTML_NAMES.includes(name)) named = name
    }
  })
  if (named === undefined) return undefined
  const read = readKomaComplexSelector(selector)
  // The page, its number and its bands hold no Markdown parts of their own: `page p` selects nothing.
  const tag = read?.tag?.toLowerCase()
  return read &&
    !(tag && MARKDOWN_HTML_NAMES.includes(tag)) &&
    !(
      read.part &&
      tag !== undefined &&
      ['page', 'page-number', 'page-header', 'page-body', 'page-footer'].includes(tag)
    )
    ? undefined
    : named
}

/** The members of a comma-separated selector list, commas inside parentheses kept. */
export function selectorMembers(input: string): string[] {
  const pieces: string[] = []
  let from = 0
  let depth = 0
  for (let index = 0; index < input.length; index++) {
    if (input[index] === '\\') index++
    else if (input[index] === '(') depth++
    else if (input[index] === ')') depth--
    else if (input[index] === ',' && depth === 0) {
      pieces.push(input.slice(from, index))
      from = index + 1
    }
  }
  pieces.push(input.slice(from))
  return pieces
}

/** A comma-separated list is atomic: never silently apply a valid subset. */
export function readKomaStyleSelectorList(input: string): KomaStyleSelector[] | undefined {
  const pieces = selectorMembers(input)
  const selectors = pieces.map(readKomaComplexSelector)
  return selectors.every((selector) => selector !== undefined)
    ? (selectors as KomaStyleSelector[])
    : undefined
}

/** Serialize a CSS string rather than letting an authored tag break out of the attribute. */
function cssString(value: string): string {
  return `"${[...value]
    .map((character) => {
      const cp = character.codePointAt(0) ?? 0
      if (cp < 0x20 || cp === 0x7f) return `\\${cp.toString(16)} `
      if (character === '"' || character === '\\') return `\\${character}`
      return character
    })
    .join('')}"`
}

/** The captions a bare tag reaches as drawn, whether a table or a figure is wrapped or not. */
const CAPTIONS = new Map([
  ['caption', 'table > caption'],
  ['figcaption', 'figcaption'],
])

/**
 * What a part is never drawn from (LANG-038): the text of a frame (its `label`, `title` and the
 * other frames that hold a line of text, which their tag selects), the page's footnotes, and the
 * pictures an `[image]` or a figure shows.
 */
const FRAME_TEXT = [
  'label',
  'title',
  'subtitle',
  'authors',
  'affiliations',
  'date',
  'footer',
  'references',
  'footnotes',
]
const NOT_A_PART = `:is(${FRAME_TEXT.map((slot) => `[data-slot="${slot}"]`).join(',')},.footnote) *,.footnote`
const NOT_A_PICTURE = '.koma:is([data-tag="image"],[data-tag="figure"]) img'

/** Each part's drawn element: every local heading is an `h3` (LANG-011), however deep its marks. */
const DRAWN_PART: Readonly<Record<string, string>> = {
  h3: ':is(h3,h4,h5,h6).heading',
}

/** A part's names as drawn, outside frames' text and footnotes, weighing a tag (LANG-038). */
function partToCss(names: readonly string[]): string {
  const drawn = names.map((name) => DRAWN_PART[name] ?? name)
  const one = drawn.length === 1 ? drawn[0] : `:is(${drawn.join(',')})`
  const not = names.includes('img') ? `${NOT_A_PART},${NOT_A_PICTURE}` : NOT_A_PART
  return `:where(${one}:not(${not})):is(koma-specificity,*)`
}

/** Keep source selector specificity independent of the rendering engine's DOM. */
export function komaSelectorToCss(selector: KomaStyleSelector, forLayout = false): string {
  if (selector.part) {
    const part = partToCss(selector.part)
    const layout = forLayout ? ':is(.koma-specificity,*)' : ''
    if (selector.previous) return `${partToCss(selector.previous)}${layout} + ${part}`
    const { part: _part, previous: _previous, ...element } = selector
    return element.tag || element.id || element.classes.length
      ? `${komaSelectorToCss(element, forLayout)} ${part}`
      : `${part}${layout}`
  }
  // Text with classes (LANG-011) is a `span`: a class or `span` selects it, a tag never does.
  const text = selector.tag === undefined && (selector.classes.length > 0 || !!selector.id)
  const checks = [
    selector.tag === 'span'
      ? '.koma-span[data-tag]'
      : text
        ? ':is(.koma,.koma-span)[data-tag]'
        : '.koma[data-tag]',
  ]
  const weight: string[] = []
  // A rule for one layout's pages (LANG-026) outweighs the same rule for every page; the caller
  // limits it to those pages.
  if (forLayout) weight.push(':is(.koma-specificity,*)')
  if (selector.tag) {
    checks.push(`[data-tag=${cssString(selector.tag)}]`)
    weight.push(':is(koma-specificity,*)')
  }
  if (selector.id) {
    checks.push(`[data-koma-id=${cssString(selector.id)}]`)
    weight.push(':is(#koma-specificity,*)')
  }
  for (const name of selector.classes) {
    const authorClass = `[data-koma-classes~=${cssString(name)}]`
    checks.push(
      name === 'chip' && (text || selector.tag === 'span')
        ? `:is(${authorClass},[data-koma-classes~="tag"])`
        : authorClass,
    )
    weight.push(':is(.koma-specificity,*)')
  }
  // A Markdown table written straight in the text is a table too (TBL-001): `table` in a theme or
  // the deck's `css:` sets it as it sets a `[table]`, so a table draws alike wrapped for `widths=`
  // or not (TBL-007). The table drawn inside a `[table]` is left out, so a size is never applied
  // twice. A Markdown table has no id or class of its own, so only the bare tag reaches it.
  if (selector.tag === 'table' && !selector.id && selector.classes.length === 0)
    return `:where(${checks.join('')}, table:not(.koma[data-tag="table"] table))${weight.join('')}`
  if (text && !selector.id && selector.classes.length === 1 && selector.classes[0] === 'mark')
    return `:where(${checks.join('')},mark)${weight.join('')}`
  // A caption is drawn as HTML draws one, and named so (THM-001): `caption` is a table's, over it,
  // and `figcaption` a figure's. Neither has an id or a class of its own.
  const drawn = selector.tag ? CAPTIONS.get(selector.tag) : undefined
  if (drawn && !selector.id && selector.classes.length === 0)
    return `:where(${checks.join('')}, ${drawn})${weight.join('')}`
  return `:where(${checks.join('')})${weight.join('')}`
}
