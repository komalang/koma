/**
 * The core tree of the Koma language (LANG-001, LANG-013, ADR-0014).
 *
 * Source tags describe editable elements. Containers also represent the document, pages,
 * speaker notes and generated regions; source provenance distinguishes authored elements.
 * Text uses a small block vocabulary.
 */

import {
  listText,
  NUMBER_PATTERN,
  readValueList,
  type ValueListItem,
  type ValueListProblem,
} from './parser/value-kinds'

/**
 * An attribute value as written: a quoted string, a length, a bare number, a word, or a list in
 * parentheses (LANG-036, LANG-037). A list that cannot be read keeps why.
 */
export type Value =
  | { type: 'string'; value: string }
  | { type: 'length'; n: number; unit: Unit }
  /** A number written another way than its plain form keeps that text for a text attribute (LANG-036). */
  | { type: 'number'; n: number; written?: string }
  | { type: 'word'; value: string }
  | { type: 'list'; items: readonly ValueListItem[]; problem?: ValueListProblem; written?: string }

type Unit = '%' | 'mm' | 'cm' | 'in' | 'pt' | 'px'

export type Attr = readonly [key: string, value: Value]

/** A node of the tree. Strings are text; `line` is where the node starts in its source. */
export interface Node {
  head: string
  attrs: Attr[]
  /** Meaning resolved from a declared Koma tag; not an authored attribute. */
  komaSemantic?: import('./semantics/koma-tags').KomaSemantic
  /** Source attributes that use names reserved by the internal node representation. */
  authoredAttrs?: Attr[]
  children: Child[]
  /**
   * A node the reader made rather than read as an element: a figure's image from its attributes,
   * or the box a run of bare text on a page is (LANG-008), which has no brackets to edit.
   */
  generated?: 'figure-image' | 'unplaced-text'
  /**
   * A figure's picture written as an `[image]` inside it (LANG-034): where that tag is written,
   * so an edit of the picture's `src`, `alt` or `crop` rewrites that tag, not the figure's.
   */
  picture?: Source
  /**
   * An `[image]` written on its own (LANG-034): drawn as a figure with no caption, and named
   * `figure` in the tree, so it draws and edits as one.
   */
  writtenAs?: 'image'
  /**
   * The tag of an element nothing defines (LANG-006): it is drawn as a plain box with no place,
   * its attributes set aside, and no edit on the canvas reaches it.
   */
  unknownTag?: string
  line?: number
  /** Where a box read from Koma text was written, so an edit can rewrite only that (LANG-014). */
  src?: Source
  /** Where the node was read from, relative to its slide: for `data-from` and for edits. */
  at?: Span
  /**
   * The groups it is written in, outermost first, between it and the element that holds it
   * (LANG-027). A group draws nothing and is no node: it is kept only as where it is written.
   */
  groups?: Source[]
  /**
   * The step and entrance effect written on the groups it is in, outermost first (LANG-027,
   * LANG-045): only groups that write a valid one. They count as its ancestors' would.
   */
  groupMotions?: GroupMotion[]
  /** A page's memos, in the order written: never drawn, presented or exported (LANG-048). */
  memos?: PageMemo[]
}

/** A group's own step and entrance effect, as written on its tag (LANG-027, LANG-045). */
export interface GroupMotion {
  /** Where the group is written. */
  at: Source
  line: number
  step?: number
  effect?: 'appear' | 'fade' | 'rise'
}

/** A memo's place and size as written: a length in `%` of the page or in `px` (LANG-048). */
export type MemoLength = { n: number; unit: '%' | 'px' }

/** A memo written on a page (LANG-048): where it is written, and its place as written. */
export interface PageMemo {
  from: number
  to: number
  /** The opening `:::` line, where its attributes are written. */
  head: { from: number; to: number }
  /** Its text, between the opening and closing lines. */
  body: { from: number; to: number }
  closed: boolean
  line: number
  x?: MemoLength
  y?: MemoLength
  w?: MemoLength
  h?: MemoLength
  collapsed: boolean
}

/** A range in a slide, with the parts edits need: a box's head, a heading's or math's body. */
interface Span {
  from: number
  to: number
  head?: { from: number; to: number }
  body?: { from: number; to: number }
}

/**
 * Offsets in the Koma text: the whole box, its `head` range (an element's tag, between `[` and
 * the content), and the content. For a page, the head is what follows `---` and the body is the lines after it.
 */
export interface Source {
  /** The source construct, independent of layout roles and generated regions. */
  kind?: 'element' | 'page' | 'notes'
  form: 'one' | 'open'
  /** A one-line box: whether it has content, and whether `:` ends its tag (LANG-005). */
  content?: boolean
  colon?: boolean
  from: number
  to: number
  head: { from: number; to: number }
  /** The content: on a one-line box after the tag, on a many-line box the lines inside. */
  body: { from: number; to: number }
}
export type Child = Node | string

/** Blocks of text inside a box. */
export const BLOCKS: ReadonlySet<string> = new Set([
  'p',
  'h',
  'ul',
  'ol',
  'dl',
  'quote',
  'pre',
  'eq',
  'img',
  'table',
  'hr',
  'fn',
  'raw',
  'figure',
  'div',
])
/** Marks inside a line of text. */
export const INLINES: ReadonlySet<string> = new Set([
  'em',
  'strong',
  's',
  'code',
  'math',
  'link',
  'br',
  'span',
  'combined-emphasis-candidate',
  'fnref',
  'raw',
])

/**
 * The element whose tag holds a figure's picture's `src`, `alt` and `crop` (LANG-034): its
 * `[image]` when it has one, else the figure itself, written on its own or the old way.
 */
export function pictureTag(figure: Node): Node {
  return figure.picture
    ? { head: 'container', attrs: [], children: [], src: figure.picture }
    : figure
}

export const node = (head: string, attrs: Attr[] = [], children: Child[] = []): Node => ({
  head,
  attrs,
  children,
})
export const str = (value: string): Value => ({ type: 'string', value })
export const word = (value: string): Value => ({ type: 'word', value })
export const listValue = (written: string): Value => {
  const read = readValueList(written)
  return 'items' in read
    ? { type: 'list', items: read.items }
    : { type: 'list', items: [], problem: read.problem, written }
}
export const pct = (n: number): Value => ({ type: 'length', n, unit: '%' })
export const px = (n: number): Value => ({ type: 'length', n, unit: 'px' })

const NUMBER = String.raw`[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?`
const LENGTH = new RegExp(`^(${NUMBER})(%|mm|cm|in|pt|px)$`)

/** Reads an unquoted value: a length such as `12mm`, a number, or else a word. */
export function parseValue(raw: string): Value {
  const m = LENGTH.exec(raw)
  if (m) return { type: 'length', n: Number(m[1]), unit: m[2] as Unit }
  // A number written another way than its plain form (`+1`, `.5`, `1e3`) keeps its text.
  if (NUMBER_PATTERN.test(raw))
    return String(Number(raw)) === raw
      ? { type: 'number', n: Number(raw) }
      : { type: 'number', n: Number(raw), written: raw }
  return word(raw)
}

export const isNode = (c: Child): c is Node => typeof c !== 'string'
export type ContainerNode = Node & { head: 'container' }
export type ElementNode = ContainerNode & { src: Source & { kind: 'element' } }
export type SourcePageNode = ContainerNode & { src: Source & { kind: 'page' } }
export type SourceNotesNode = ContainerNode & { src: Source & { kind: 'notes' } }

export const isContainer = (c: Child): c is ContainerNode => isNode(c) && c.head === 'container'
/** An authored bracket element, even when its attributes resemble a structural role. */
export const isElement = (c: Child): c is ElementNode => isContainer(c) && c.src?.kind === 'element'
export const isSourcePage = (c: Child): c is SourcePageNode =>
  isContainer(c) && c.src?.kind === 'page'
export const isSourceNotes = (c: Child): c is SourceNotesNode =>
  isContainer(c) && c.src?.kind === 'notes'
export const nodes = (n: Node): Node[] => n.children.filter(isNode)

export const attr = (n: Node, key: string): Value | undefined =>
  n.attrs.find(([k]) => k === key)?.[1]

/**
 * A string or word attribute as text. A list reads as the text its attribute's reader takes
 * (LANG-037), so a list and the quoted form written before it read the same; a list the
 * attribute cannot take reads as nothing.
 */
export function text(n: Node, key: string): string | undefined {
  const v = attr(n, key)
  if (v?.type === 'list') return v.problem ? undefined : listText(key, v.items)
  if (v?.type === 'number') return v.written
  return v?.type === 'string' || v?.type === 'word' ? v.value : undefined
}

/** The page containers directly under the document root. */
export const pages = (root: Node): Node[] =>
  nodes(root).filter((c) => isContainer(c) && text(c, 'role') === 'page')

/** Visits a node and its descendants in order; returning false skips a node's children. */
export function walk(n: Node, enter: (n: Node) => boolean | undefined): void {
  if (enter(n) === false) return
  for (const c of nodes(n)) walk(c, enter)
}

/** The nodes whose range holds `at`, innermost first. */
export function pathAt(root: Node, at: number): Node[] {
  const path: Node[] = []
  walk(root, (n) => {
    if (n.at && (at < n.at.from || at > n.at.to)) return false
    if (n.at) path.unshift(n)
    return undefined
  })
  return path
}

/** All the text in a node, without marks. */
export const textOf = (c: Child): string =>
  typeof c === 'string' ? c : c.children.map(textOf).join('')
