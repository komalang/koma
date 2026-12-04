import type { Data, Literal, Parent } from 'unist'
import type { Line } from '../parser/lines'
import type { ValueKind, ValueListItemKind } from '../parser/value-kinds'
import type { Position } from './position'

/**
 * The version of the promised shape of the Koma AST (KAST-004): its node kinds, their fields,
 * the kinds of `sourceLine` and of values, and the positions. Any change to that shape, even an
 * added field or kind, takes the next number and a new schema, `koma-parse-v<n>.schema.json`;
 * `data` and the parser's internals change without it.
 */
export const AST_VERSION = 1

/**
 * The Koma AST (KAST-001): concrete syntax nodes; all source text remains authoritative outside
 * the tree. Every node is a unist node (KAST-002): parents extend `Parent`, nodes holding text
 * extend `Literal`, the rest `Node`, so conformance is checked by the type system. Each node owning
 * an authored line keeps the scanner's classification of it in unist `data`, so the semantic
 * reader projects the tree alone (LANG-013). Plain data: it survives JSON.
 */
export interface AstDocument extends Parent {
  type: 'root'
  children: AstChild[]
  position: Position
  /** The mark of a fence still open at the end of the source, if any. */
  data: RootData
}
interface RootData extends Data {
  openFence: string | null
}
interface LineData extends Data {
  line: Line
}
interface ElementData extends LineData {
  close?: Line
}
export interface AstElement extends Parent {
  type: 'element'
  tagName: string | null
  children: AstChild[]
  position: Position
  /** Authored block delimiter lines, including indentation and trailing whitespace. */
  opening?: Position
  closing?: { position: Position; bracket: number; inline: boolean }
  /** The opening (or one-line) line and, for a block, its closing line. */
  data: ElementData
}
export interface AstTag extends Parent {
  type: 'elementTag'
  children: AstToken[]
  position: Position
}
export type AstToken = AstSelectorToken | AstAttributeAssignmentToken | AstBareWordToken
interface AstTokenBase extends Literal {
  type: 'tagToken'
  value: string
  position: Position
}
interface AstSelectorToken extends AstTokenBase {
  kind: 'selector'
}
interface AstAttributeAssignmentToken extends AstTokenBase {
  kind: 'attributeAssignment'
  /** UTF-16 index of `=` within value; derives both raw parts without duplicate stored ranges. */
  separator: number
  /** The kind of the value as written (KAST-003, LANG-036); what it means is the attribute's. */
  valueKind: ValueKind
  /** A list's items, each with its kind and place (KAST-003, LANG-037). */
  items?: AstListItem[]
}
/** One item of a list in a tag (KAST-003): an item more than one word is an `expression`. */
export interface AstListItem {
  valueKind: ValueListItemKind
  value: string
  position: Position
  items?: AstListItem[]
}
/** A bare word in a tag (LANG-004): kept as written, with no meaning. */
interface AstBareWordToken extends AstTokenBase {
  kind: 'bareWord'
}
/**
 * The kinds of authored line a `sourceLine` holds (KAST-001 lists the same set). Element lines
 * (`one`, `open` and a matched `close`) become `element` nodes and never appear here.
 */
export type AstSourceLineKind =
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
export interface AstSourceLine extends Literal {
  type: 'sourceLine'
  kind: AstSourceLineKind
  value: string
  finding?: string
  fence?: 'code' | 'math'
  /** Raw UTF-16 offset within a setting line; semantic YAML values remain separate. */
  settingValueAt?: number
  position: Position
  data: LineData
}
export interface AstRaw extends Literal {
  type: 'raw'
  value: string
  position: Position
}
/** Complete authored YAML block; values are interpreted separately from concrete syntax. */
export interface AstSettings extends Parent {
  type: 'settings'
  scope: 'document' | 'page'
  body: Position
  children: AstSourceLine[]
  position: Position
}
export interface AstDiagnostic {
  code: string
  level: 'error' | 'warning' | 'note'
  position: Position
  detail?: string
}
/** Opaque presenter-only source, including unclosed blocks. */
export interface AstNotes extends Parent {
  type: 'notes'
  body: Position
  closed: boolean
  children: AstSourceLine[]
  position: Position
}
/**
 * A memo on the page (LANG-048): its opening `:::` line's attributes as tag tokens, and its text,
 * opaque source kept out of every output, including unclosed blocks.
 */
export interface AstMemo extends Parent {
  type: 'memo'
  attributes: AstToken[]
  body: Position
  closed: boolean
  children: AstSourceLine[]
  position: Position
}
export interface AstPage extends Parent {
  type: 'page'
  /** Absent for an implicit first page: no delimiter was authored. */
  boundary?: Position
  /** Source after the opening delimiter and complete YAML; notes remain here. */
  body: Position
  children: AstChild[]
  position: Position
}
export type AstChild =
  | AstElement
  | AstTag
  | AstSourceLine
  | AstRaw
  | AstSettings
  | AstPage
  | AstNotes
  | AstMemo

export type AstNode = AstDocument | AstChild | AstToken

/** Visit authored nodes in source order, including page-owned syntax. */
export function* walkAst(node: AstNode): Generator<AstNode> {
  yield node
  if ('children' in node) for (const child of node.children) yield* walkAst(child)
}
