/**
 * `@komalang/koma` as a library (REL-004): parse, lint and format Koma source, and the types of
 * the Koma AST (KAST-001 to KAST-004). Nothing here draws, reads files or touches the network.
 *
 * The node types are unist nodes (KAST-002), written out here so that they need no other
 * package: unist tools such as `unist-util-visit` accept them as they are.
 */

/** The version of the Koma AST's promised shape that this package builds (KAST-004). */
export declare const AST_VERSION: 1

/** The Koma AST of a source (CLI-011, KAST-001): a unist tree with source positions. */
export declare function parse(source: string): Root

/**
 * What the linter finds in a source (CLI-003): syntax and meaning alike, read through the Koma
 * AST, with the official theme the source names, or with `options.themeSource`, the text of a
 * `theme.koma` the caller has read. The one entry point for diagnostics.
 */
export declare function lint(source: string, options?: LintOptions): Finding[]

/** How `lint` reads a source. */
export interface LintOptions {
  /** The text of an external `theme.koma` to check against, instead of the theme named. */
  themeSource?: string
}

/** The standard form of a source (LANG-019, CLI-004); what cannot be formatted safely is kept. */
export declare function format(source: string): string

/**
 * The changes `format` makes, for an editor to apply as one undoable step: the whole source, or
 * only the structure a selection (UTF-16 offsets) touches (LANG-019).
 */
export declare function formatEdits(
  source: string,
  selection?: { from: number; to: number },
): FormatEdits

/** What formatting would change (LANG-019). */
export interface FormatEdits {
  /** Disjoint changes in source order, in UTF-16 offsets of the source given. */
  changes: Change[]
  /** What was left as written because it does not read as structure. */
  skipped: Finding[]
  /** Whether settings, a reserved block or notes that cannot be read were among them. */
  held: boolean
}

/** A place in the source: line and column from 1, offset from 0, in UTF-16 code units. */
export interface Point {
  line: number
  column: number
  offset: number
}

/** A half-open range of the exact source given to `parse`. */
export interface Position {
  start: Point
  end: Point
}

/**
 * The parser's own records, which `parse` keeps so the tree can be read again. Not promised
 * (KAST-001): read nothing from it. `koma parse --json` leaves it out.
 */
export type InternalData = object

/** The whole source. */
export interface Root {
  type: 'root'
  position: Position
  children: Child[]
  data?: InternalData | undefined
}

/** A page. `boundary` is absent for an implicit first page. */
export interface Page {
  type: 'page'
  position: Position
  boundary?: Position
  body: Position
  children: Child[]
  data?: InternalData | undefined
}

/** A complete YAML settings block; its values are read separately. */
export interface Settings {
  type: 'settings'
  position: Position
  scope: 'document' | 'page'
  body: Position
  children: SourceLine[]
  data?: InternalData | undefined
}

/** Presenter notes: opaque source, including an unclosed block. */
export interface Notes {
  type: 'notes'
  position: Position
  body: Position
  closed: boolean
  children: SourceLine[]
  data?: InternalData | undefined
}

/** A memo on the page, kept out of every output. */
export interface Memo {
  type: 'memo'
  position: Position
  attributes: TagToken[]
  body: Position
  closed: boolean
  children: SourceLine[]
  data?: InternalData | undefined
}

/** An element: one line, or a block with its opening and closing lines. */
export interface Element {
  type: 'element'
  position: Position
  tagName: string | null
  children: Child[]
  opening?: Position
  closing?: { position: Position; bracket: number; inline: boolean }
  data?: InternalData | undefined
}

/** An element's tag, as tokens. */
export interface ElementTag {
  type: 'elementTag'
  position: Position
  children: TagToken[]
  data?: InternalData | undefined
}

/** A word of a tag. */
export type TagToken = SelectorToken | AttributeAssignmentToken | BareWordToken

/** A selector: the name, class or id of the element. */
export interface SelectorToken {
  type: 'tagToken'
  position: Position
  kind: 'selector'
  value: string
  data?: InternalData | undefined
}

/** An attribute written `name=value`. */
export interface AttributeAssignmentToken {
  type: 'tagToken'
  position: Position
  kind: 'attributeAssignment'
  value: string
  /** The UTF-16 index of `=` in `value`. */
  separator: number
  valueKind: ValueKind
  items?: ListItem[]
  data?: InternalData | undefined
}

/** A bare word, kept as written. */
export interface BareWordToken {
  type: 'tagToken'
  position: Position
  kind: 'bareWord'
  value: string
  data?: InternalData | undefined
}

/** The kind of an attribute's value as written (KAST-003). */
export type ValueKind =
  | 'word'
  | 'number'
  | 'percentage'
  | 'dimension'
  | 'hash'
  | 'quotedString'
  | 'valueList'
  | 'invalid'

/** The kind of one item of a list value (KAST-003). */
export type ListItemKind =
  | 'word'
  | 'number'
  | 'percentage'
  | 'dimension'
  | 'hash'
  | 'quotedString'
  | 'valueList'
  | 'expression'

/** One item of a list value `(a, b)`. Not a node. */
export interface ListItem {
  valueKind: ListItemKind
  value: string
  position: Position
  items?: ListItem[]
}

/** The kinds of `sourceLine` (KAST-001). */
export type SourceLineKind =
  | 'setting'
  | 'setting-other'
  | 'front'
  | 'blank'
  | 'page'
  | 'attribute-line'
  | 'comment'
  | 'blocked'
  | 'notes'
  | 'memo'
  | 'fenced'
  | 'literal'
  | 'text'

/** One authored line that is not an element line. */
export interface SourceLine {
  type: 'sourceLine'
  position: Position
  kind: SourceLineKind
  value: string
  finding?: string
  fence?: 'code' | 'math'
  settingValueAt?: number
  data?: InternalData | undefined
}

/** Source text kept as written. */
export interface Raw {
  type: 'raw'
  position: Position
  value: string
  data?: InternalData | undefined
}

/** A node that can be the child of a root, page or element. */
export type Child = Element | ElementTag | SourceLine | Raw | Settings | Page | Notes | Memo

/** Any node of the Koma AST. */
export type Node = Root | Child | TagToken

/** A source change: replace `from` to `to` (UTF-16 offsets) with `insert`. */
export interface Change {
  from: number
  to: number
  insert: string
}

/** What the linter found (CLI-003). `code` is one of the diagnostics the language lists. */
export interface Finding {
  level: 'error' | 'warning' | 'note'
  code: string
  /** The line it is about, from 1. */
  line?: number
  detail?: string
  /** The exact UTF-16 range, when the finding owns one. */
  range?: { from: number; to: number }
  /** The one change that repairs it, when there is exactly one. */
  fix?: Change
  /** Whether `fix` keeps the meaning, when it differs from what the code's fixes usually do. */
  safe?: boolean
  /** The changes to choose from, when more than one repairs it. */
  options?: Change[]
  /** What else to say with it. */
  hints?: string[]
}
