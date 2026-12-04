/**
 * Line-level rules shared by the slide splitter, the per-slide parser and the
 * editors, so that all agree on what opens and closes a construct.
 *
 * Except for the marks at the heads of lines below, each takes a line's text
 * after up to three spaces of indentation (see `unindented`); a line indented
 * further is code.
 */

/** A line of `---` alone: one the box editor's guard escapes (LYT-005). */
export const isSeparator = (line: string) => /^---[ \t]*$/.test(line)

/** The line without up to three spaces of indentation, or null when it is indented code. */
export function unindented(line: string): string | null {
  return /^ {4}/.test(line) ? null : line.replace(/^ {0,3}/, '')
}

/** A line that starts a `$$` math block (FMT-011). */
export const startsMath = (text: string) => text.startsWith('$$')

/** A line that ends a `$$` math block. */
export const endsMath = (text: string) => text.trimEnd().endsWith('$$')

/**
 * The marks at the heads of lines that the editors read: a list item's, a heading's and a
 * quote's. These take a line as written, indent and all; an item's indent is its depth.
 */

/** A list item's mark: a bullet, or a number and its delimiter (groups: number, delimiter). */
const ITEM_MARK = String.raw`[-*+]|(\d+)([.)])`

export interface ItemHead {
  indent: string
  /** The mark as written: `-`, `*`, `+`, or a number and its delimiter. */
  mark: string
  number: string | undefined
  /** How long the head is: the indent, the mark and the space after it. */
  length: number
}

const ITEM_HEAD = new RegExp(`^(\\s*)(${ITEM_MARK}) `)

/** A list item's head: its indent, its mark and one space after it. */
export function itemHead(line: string): ItemHead | null {
  const match = ITEM_HEAD.exec(line)
  if (!match) return null
  const [head, indent = '', mark = '', number] = match
  return { indent, mark, number, length: head.length }
}

/** A heading's head, its `#` marks and one space after them; `isHeading` is the parser's rule. */
export function headingHead(line: string): { level: number; length: number } | null {
  const match = /^(#{1,6}) /.exec(line)
  return match?.[1] ? { level: match[1].length, length: match[0].length } : null
}

/**
 * Koma text: a heading in it, at the page's top level or inside an element, is one inside the
 * page's body, under the deck's title (h1) and the page's title (h2) (LANG-017).
 */
export type HeadingScope = 'koma'

/**
 * HTML heading level for a heading written with `written` marks (LANG-017): in Koma text `#` is
 * h3 and each further mark one deeper, up to h6; elsewhere, as written.
 */
export function semanticHeadingLevel(written: number, scope?: HeadingScope): number {
  const offset = scope === 'koma' ? 2 : 0
  return Math.min(6, Math.max(1, written + offset))
}

/** How long the mark at a line's head is that the canvas hides: a heading's, an item's, a quote's. */
export function blockMarkLength(line: string): number | undefined {
  return (
    headingHead(line)?.length ?? itemHead(line)?.length ?? (line.startsWith('> ') ? 2 : undefined)
  )
}

export interface ListLine {
  indent: string
  /** The mark as written: an item's, or `>` for a quote. */
  mark: string
  number: string | undefined
  delimiter: string | undefined
  /** The space after the mark, undefined on a line with only its mark. */
  space: string | undefined
  words: string
}

const LIST_LINE = new RegExp(`^(\\s*)(${ITEM_MARK}|>)(?:(\\s+)(.*))?$`)

/** A line of a list or a quote: its indent, its mark and what follows it. */
export function listLine(line: string): ListLine | null {
  const match = LIST_LINE.exec(line)
  if (!match) return null
  const [, indent = '', mark = '', number, delimiter, space, words = ''] = match
  return { indent, mark, number, delimiter, space, words }
}

export interface LineMark {
  indent: string
  /** The mark with the blanks after it, empty when the line has none. */
  mark: string
  kind: 'heading' | 'bullet' | 'number' | 'quote' | undefined
  /** A heading's level, 0 for the other kinds. */
  level: number
  /** How long the indent and the mark are. */
  length: number
}

// Looser than `itemHead` and `headingHead`: any blanks may follow the mark, and a heading may be
// indented, as the format pane reads a line's type and takes its mark off (FP-004).
const LINE_MARK = new RegExp(String.raw`^(\s*)(?:(#{1,6})\s+|(${ITEM_MARK})\s+|>\s?)?`)

/** A line's indent, and the mark that makes it a heading, an item or a quote. */
export function lineMark(line: string): LineMark {
  const match = LINE_MARK.exec(line)
  const [head = '', indent = '', hashes, item, number] = match ?? []
  const mark = head.slice(indent.length)
  const kind = hashes ? 'heading' : number ? 'number' : item ? 'bullet' : mark ? 'quote' : undefined
  return { indent, mark, kind, level: hashes?.length ?? 0, length: head.length }
}

/**
 * A line, after its indent, that starts a block other than a paragraph: a heading, an item, a
 * quote, a directive, math, code or a table. A footnote's definition does not run on into it.
 */
export const startsBlock = (text: string) => STARTS_BLOCK.test(text)

const STARTS_BLOCK = new RegExp(
  String.raw`^(?:#{1,6}(?:\s|$)|(?:${ITEM_MARK})\s|>|:::|\$\$|\`{3}|~{3}|\|)`,
)

/** A line that opens or closes code or a math block, as the editors count them. */
export const isCodeEdge = (line: string) => /^\s*(```|~~~|\$\$)/.test(line)

/** The name in a `::name::` line, or undefined: a line the box editor's guard escapes (LYT-005). */
export const slotSeparator = (text: string) => /^::([a-z][a-z-]*)::[ \t]*$/.exec(text)?.[1]

/** A line that closes a directive with any number of colons. */
export const closesDirective = (text: string) => /^:{3,}[ \t]*$/.test(text)
