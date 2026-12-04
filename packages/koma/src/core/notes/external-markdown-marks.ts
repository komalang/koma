/**
 * Source-backed emphasis for explicitly imported Markdown. Normal Koma input never uses
 * these rules. Reuse the Markdown reader rather than guessing from runs of underscores.
 */
import { GFM, type MarkdownConfig, parser, Strikethrough, Table } from '@lezer/markdown'
import { astProjectScan, astScan } from '../lang/ast/scan'
import { applyChanges } from '../lang/format'
import type { TextChange } from '../lang/format/text-difference'
import { parseKoma } from '../lang/parser'
import { parseInline } from '../lang/parser/markdown/markdown'
import { projectWritten } from '../lang/text'
import { text, walk } from '../lang/tree'
import { footnoteSyntax } from './footnote'
import { mathSyntax } from './math'

export type MarkdownDialect = 'commonmark' | 'gfm' | 'pandoc'

const pandocUnderline: MarkdownConfig = {
  defineNodes: ['PandocUnderline', 'UnderlineMark'],
  parseInline: [
    {
      name: 'PandocUnderline',
      before: 'Link',
      parse(cx, next, pos) {
        if (next !== 91 || cx.char(pos - 1) === 33) return -1
        const endOfLine = cx.text.indexOf('\n', pos - cx.offset)
        const end = endOfLine < 0 ? cx.end : cx.offset + endOfLine
        const source = cx.slice(pos, end)
        if (!/\]\{[ \t]*\.underline[ \t]*\}/.test(source)) return -1
        const [candidate] = parseInline(source, undefined, pos, [], true, false, 'legacy')
        if (typeof candidate !== 'object' || candidate.head !== 'span') return -1
        const at = candidate.at
        if (
          at?.from !== pos ||
          !at.body ||
          candidate.attrs.length !== 1 ||
          text(candidate, 'class') !== 'underline'
        )
          return -1
        return cx.addElement(
          cx.elt('PandocUnderline', pos, at.to, [
            cx.elt('UnderlineMark', pos, at.body.from),
            ...cx.parser.parseInline(cx.slice(at.body.from, at.body.to), at.body.from),
            cx.elt('UnderlineMark', at.body.to, at.to),
          ]),
        )
      },
    },
  ],
}

const readers = {
  commonmark: parser,
  gfm: parser.configure(GFM),
  pandoc: parser.configure([Table, Strikethrough, mathSyntax, footnoteSyntax, pandocUnderline]),
}
/** GFM with `$…$` and `$$…$$`, as the Markdown of slide tools (Marp, Slidev) writes math. */
const gfmMath = readers.gfm.configure(mathSyntax)

export interface MarkdownMarksOptions {
  /** Whether GFM reads `$` as math, kept as written; Pandoc always does, CommonMark never. */
  readonly math?: boolean
}

const opaque = new Set([
  'CodeBlock',
  'FencedCode',
  'InlineCode',
  'InlineMath',
  'MathBlock',
  'HTMLBlock',
  'HTMLTag',
  'URL',
  'LinkTitle',
  'LinkReference',
  'Image',
  'Escape',
])
const notText = new Set(['HTMLTag', 'URL', 'LinkTitle', 'LinkReference'])

const BOLD = 1
const ITALIC = 2
const STRIKE = 4
const UNDERLINE = 8
const HIGHLIGHT = 16
const externalStyles = new Map([
  ['StrongEmphasis', BOLD],
  ['Emphasis', ITALIC],
  ['Strikethrough', STRIKE],
  ['PandocUnderline', UNDERLINE],
])
const externalDelimiters = new Set(['EmphasisMark', 'StrikethroughMark', 'UnderlineMark'])

function paint(styles: Uint8Array, from: number, to: number, flag: number) {
  for (let at = from; at < to; at++) styles[at] = (styles[at] ?? 0) | flag
}

function komaStyles(source: string): Uint8Array | undefined {
  // Koma may suppress a malformed element even when its line is classified as text.
  const tree = parseKoma(source)
  const plain = astScan(source, tree).lines.every(
    (line) =>
      line.kind === 'blank' ||
      line.kind === 'fenced' ||
      (line.kind === 'text' &&
        line.finding !== 'missing-colon' &&
        line.finding !== 'unclosed-element' &&
        line.finding !== 'unclosed-settings'),
  )
  if (!plain) return undefined
  const styles = new Uint8Array(source.length)
  walk(projectWritten(source, astProjectScan(source, tree)).tree, ({ head, at }) => {
    if (!at?.body) return undefined
    const { from, to } = at.body
    if (head === 'strong') paint(styles, from, to, from - at.from === 3 ? BOLD | ITALIC : BOLD)
    else if (head === 'em') paint(styles, from, to, ITALIC)
    else if (head === 's') paint(styles, from, to, STRIKE)
    else if (head === 'mark') paint(styles, from, to, HIGHLIGHT)
    else if (head === 'span' && source.startsWith('__', at.from)) paint(styles, from, to, UNDERLINE)
    return undefined
  })
  return styles
}

/** Translate typography only when the two readers assign the same styles to its text. */
export function importMarkdownMarks(
  source: string,
  dialect: MarkdownDialect,
  options: MarkdownMarksOptions = {},
): string | undefined {
  const reader = dialect === 'gfm' && options.math ? gfmMath : readers[dialect]
  const edits: TextChange[] = []
  const occupied = new Uint8Array(source.length)
  const hidden = new Uint8Array(source.length)
  const expected = new Uint8Array(source.length)
  const change = (from: number, to: number, insert: string, delimiter = false) => {
    occupied.fill(1, from, to)
    if (delimiter) hidden.fill(1, from, to)
    edits.push({ from, to, insert })
  }
  reader.parse(source).iterate({
    enter({ name, from, to }) {
      if (opaque.has(name)) {
        occupied.fill(1, from, to)
        if (notText.has(name)) hidden.fill(1, from, to)
        return false
      }
      const style = externalStyles.get(name)
      if (style !== undefined) paint(expected, from, to, style)
      if (externalDelimiters.has(name)) {
        occupied.fill(1, from, to)
        hidden.fill(1, from, to)
      }
      if (name === 'UnderlineMark') change(from, to, '__', true)
      if (name === 'EmphasisMark' && source[from] === '_')
        change(from, to, '*'.repeat(to - from), true)
      if (name === 'HorizontalRule') change(from, to, '***', true)
      if (name === 'TableDelimiter' && source.startsWith('---', from)) change(from, from, '| ')
      return undefined
    },
  })
  // These runs were literal in the input and would otherwise become underlines or highlights.
  for (const run of source.matchAll(/_{2,}|={2,}/g)) {
    const end = run.index + run[0].length
    for (let at = run.index; at + 1 < end; ) {
      if (occupied[at] || occupied[at + 1]) {
        at++
        continue
      }
      let to = at + 2
      while (to < end && !occupied[to]) to++
      change(at, to, `\\${run[0].charAt(0)}`.repeat(to - at))
      at = to
    }
  }
  // Outside Pandoc, bracketed attributes are ordinary written characters.
  if (dialect !== 'pandoc')
    for (const opening of source.matchAll(/(?<=\])\{(?=[ \t]*[.#\p{L}_])/gu))
      if (!occupied[opening.index]) change(opening.index, opening.index + 1, '\\{')
  // A `$` outside math is a written character; Pandoc's own import keeps its earlier output.
  if (dialect !== 'pandoc')
    for (const dollar of source.matchAll(/\$/g))
      if (!occupied[dollar.index]) change(dollar.index, dollar.index + 1, '\\$')
  for (const opening of source.matchAll(/[_^](?=\{)/g))
    if (!occupied[opening.index]) change(opening.index, opening.index + 1, `\\${opening[0]}`)
  // A `;` at a line's start would hide the line as a comment (LANG-003).
  for (const line of source.matchAll(/^[ \t]*;/gm)) {
    const mark = line.index + line[0].length - 1
    if (!occupied[mark]) change(mark, mark + 1, '\\;')
  }

  edits.sort((a, b) => a.from - b.from)
  const imported = applyChanges(source, edits)
  const actual = komaStyles(imported)
  if (!actual) return undefined
  let next = 0
  let shift = 0
  for (let at = 0; at < source.length; at++) {
    for (let edit = edits[next]; edit && edit.to <= at; edit = edits[++next])
      shift += edit.insert.length - (edit.to - edit.from)
    const edit = edits[next]
    // Delimiters are hidden. Any visible replacement escapes each original character in place.
    const escaped = edit && edit.from <= at ? at - edit.from + 1 : 0
    if (
      !hidden[at] &&
      !/\s/.test(source[at] ?? '') &&
      expected[at] !== actual[at + shift + escaped]
    )
      return undefined
  }
  return imported
}
