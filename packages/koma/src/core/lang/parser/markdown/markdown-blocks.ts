/** Lines of a box's text read into blocks (LANG-011). */

import { rowParts } from '../../semantics/tables/table-row'
import { type Attr, type Child, type Node, node, str, word } from '../../tree'
import {
  DEFINITION,
  DEFINITION_GOES_ON,
  fenceCloses,
  fenceOpen,
  footnoteDefinition,
  LIST,
  RULE,
} from './markdown-block-marks'
import { parseInline } from './markdown-inline'
import { buildList, type Entry } from './markdown-list'
import { type InlineSpan, KOMA_UNDERSCORES, type Underscores } from './markdown-marks'
import { rowGoesOn, table, tableAt } from './markdown-table'

/**
 * Reads lines of Markdown into blocks. Given where each line starts in the text, every top-level
 * block gets the range it was read from (`at`), so the deck can place and edit it. Given `spans`
 * too, it records the marks it reads, at the head of a line and inside it, for the tagger
 * (LANG-018).
 */
export function parseBlocks(
  lines: readonly string[],
  starts?: readonly number[],
  spans?: InlineSpan[],
  underscores: Underscores = KOMA_UNDERSCORES,
  orderedItems?: Map<number, number>,
): Node[] {
  const out: Node[] = []
  /** Records a span in line `k`, from column `a` to `b`. */
  const note = (kind: InlineSpan['kind'], k: number, a: number, b: number, table = false) => {
    const at = starts?.[k]
    if (spans && at !== undefined && b > a)
      spans.push({ kind, from: at + a, to: at + b, ...(table ? { table } : {}) })
  }
  /** Reads `text`, found at column `col` of line `k`, recording its marks. */
  const inline = (text: string, k: number, col: number) =>
    parseInline(
      text,
      spans && starts ? spans : undefined,
      (starts?.[k] ?? 0) + col,
      [],
      !!starts,
      false,
      underscores,
    )
  /** Where `part` begins in line `k`, looking from column `from`. */
  const colOf = (k: number, part: string, from = 0) => (lines[k] ?? '').indexOf(part, from)
  const para: string[] = []
  let paraAt = 0
  /** Gives the last block the range from line `first` to the line before `i`. */
  const mark = (first: number, i: number) => {
    const n = out.at(-1)
    const last = Math.min(i, lines.length) - 1
    if (!n || !starts || last < first) return
    const from = starts[first] ?? 0
    n.at = { from, to: (starts[last] ?? from) + (lines[last] ?? '').length }
  }
  const flush = () => {
    if (!para.length) return
    const children: Child[] = []
    para.forEach((l, k) => {
      if (k) children.push(node('br'))
      const t = l.replace(/\r$/, '')
      children.push(...inline(t, paraAt + k, colOf(paraAt + k, t)))
    })
    out.push(node('p', [], children))
    mark(paraAt, paraAt + para.length)
    para.length = 0
  }
  // The lines the last definition list was read from, so a term after it, with only blank lines
  // between, goes on in the same list (LANG-030).
  let listFrom = -1
  let listTo = -1
  let i = 0
  while (i < lines.length) {
    const first = i
    const line = lines[i] ?? ''
    const t = line.trim()
    const fence = fenceOpen(line)
    const oneLineEq = /^\$\$(.+)\$\$$/.exec(t)
    const heading = /^(#{1,6})\s+(.*?)\s*#*$/.exec(t)
    const rule = RULE.test(line)
    const dashes = /^[ \t]*-(?:[ \t]*-){2,}[ \t]*\r?$/.test(line)
    const image = /^!\[((?:\\.|[^\\\]])*)\]\(([^)\s]+)\)$/.exec(t)
    const footnote = footnoteDefinition(t)
    if (t === '') {
      flush()
      i++
    } else if (fence) {
      flush()
      const body: string[] = []
      const open = colOf(i, fence.mark)
      note('mark', i, open, open + fence.mark.length)
      i++
      while (i < lines.length && !fenceCloses(lines[i] ?? '', fence.mark)) {
        note('code-block', i, 0, (lines[i] ?? '').replace(/\r$/, '').length)
        body.push((lines[i++] ?? '').replace(/\r$/, ''))
      }
      if (i < lines.length) {
        const close = lines[i] ?? ''
        note('mark', i, close.length - close.trimStart().length, close.trimEnd().length)
      }
      // An unclosed fence ends where its text ends: trailing blanks are spacing before the
      // next structure, so formatting may add or keep them without changing the code.
      if (i >= lines.length) while (body.length && !body.at(-1)?.trim()) body.pop()
      i++
      const info = /^(\S+)(?:[ \t]+(.*))?$/.exec(fence.info)
      const attrs: Attr[] = []
      if (info?.[1]) attrs.push(['lang', word(info[1])])
      if (info?.[2]) attrs.push(['meta', str(info[2])])
      out.push(node('pre', attrs, [body.join('\n')]))
    } else if (t === '$$') {
      flush()
      const body: string[] = []
      i++
      while (i < lines.length && (lines[i] ?? '').trim() !== '$$')
        body.push((lines[i++] ?? '').replace(/\r$/, ''))
      i++
      out.push(node('eq', [], [body.join('\n').trim()]))
    } else if (oneLineEq) {
      flush()
      note('math', i, colOf(i, '$$'), line.trimEnd().length)
      out.push(node('eq', [], [(oneLineEq[1] ?? '').trim()]))
      i++
    } else if (rule) {
      flush()
      out.push(node('hr'))
      note('mark', i, line.length - line.trimStart().length, line.trimEnd().length)
      i++
    } else if (heading) {
      flush()
      const level = (heading[1] ?? '').length
      const words = heading[2] ?? ''
      const hashes = colOf(i, '#')
      const at = words ? colOf(i, words, hashes + level) : hashes + level
      note('mark', i, hashes, hashes + level)
      // The heading is the whole line after its marks; the words' own marks are inside it.
      note('heading', i, hashes + level, line.trimEnd().length)
      const trail = /\s#+\s*$/.exec(line.slice(at + words.length))
      if (trail)
        note('mark', i, line.lastIndexOf('#') - trail[0].trim().length + 1, line.trimEnd().length)
      out.push(node('h', [['level', { type: 'number', n: level }]], inline(words, i, at)))
      i++
    } else if (footnote) {
      // A footnote, `[^label]: its text` on a line of its own (LANG-024).
      flush()
      const words = footnote[2] ?? ''
      const col = words ? colOf(i, t) + t.length - words.length : line.replace(/\r$/, '').length
      const definition = node('fn', [['label', word(footnote[1] ?? '')]], inline(words, i, col))
      out.push(definition)
      mark(first, i + 1)
      if (definition.at) {
        const from = definition.at.from + col
        definition.at.body = { from, to: from + words.length }
      }
      i++
    } else if (tableAt(lines, i)) {
      flush()
      const rows: { written: string; from: number | undefined }[] = []
      // The head and the delimiter row, which `tableAt` has read, then the rows that go on.
      do {
        if (spans) tableMarks(lines[i] ?? '', i, rows.length === 1, rows.length === 0)
        rows.push({ written: lines[i] ?? '', from: starts?.[i] })
        i++
      } while (i < lines.length && (rows.length < 2 || rowGoesOn(lines[i] ?? '')))
      out.push(table(rows, underscores))
    } else if (t.startsWith('>')) {
      flush()
      const q: string[] = []
      const qStarts: number[] = []
      while (i < lines.length && /^\s*>/.test(lines[i] ?? '')) {
        const l = lines[i] ?? ''
        const prefix = /^\s*>\s?/.exec(l)?.[0] ?? ''
        note('mark', i, prefix.indexOf('>'), prefix.indexOf('>') + 1)
        q.push(l.slice(prefix.length))
        qStarts.push((starts?.[i] ?? 0) + prefix.length)
        i++
      }
      out.push(node('quote', [], parseBlocks(q, starts && qStarts, spans, underscores)))
    } else if (para.length === 1 && DEFINITION.test(line)) {
      // A definition list (LANG-030): the paragraph's one line is the term, and each line that
      // starts with `: ` describes it. Only a one-line paragraph is a term, so a `: ` line in
      // running text, or after any other block, stays text.
      const termAt = paraAt
      const term = (para[0] ?? '').replace(/\r$/, '').trim()
      para.length = 0
      const before = out.at(-1)
      const goesOn =
        before?.head === 'dl' && listTo >= 0 && lines.slice(listTo, termAt).every((l) => !l.trim())
      const list = goesOn && before ? before : node('dl')
      if (!goesOn) listFrom = termAt
      list.children.push(node('dt', [], inline(term, termAt, colOf(termAt, term))))
      for (let m = DEFINITION.exec(line); m; m = DEFINITION.exec(lines[i] ?? '')) {
        const k = i
        const colon = (lines[k] ?? '').indexOf(':')
        note('mark', k, colon, colon + 1)
        const words = (m[1] ?? '').replace(/\r$/, '').trimEnd()
        const firstWord = words
          ? colOf(k, words, colon + 1)
          : (lines[k] ?? '').replace(/\r$/, '').length
        const children: Child[] = [...inline(words, k, firstWord)]
        i++
        while (
          i < lines.length &&
          DEFINITION_GOES_ON.test(lines[i] ?? '') &&
          !DEFINITION.test(lines[i] ?? '')
        ) {
          const more = (lines[i] ?? '').replace(/\r$/, '').trim()
          children.push(node('br'), ...inline(more, i, colOf(i, more)))
          i++
        }
        const description = node('dd', [], [node('p', [], children)])
        if (starts) {
          const from = starts[k] ?? 0
          const to = (starts[i - 1] ?? from) + (lines[i - 1] ?? '').replace(/\r$/, '').length
          description.at = { from, to, body: { from: from + firstWord, to } }
        }
        list.children.push(description)
      }
      if (!goesOn) out.push(list)
      mark(listFrom, i)
      listTo = i
    } else if (!dashes && LIST.test(line)) {
      flush()
      const entries: Entry[] = []
      for (;;) {
        const m = i < lines.length ? LIST.exec(lines[i] ?? '') : null
        if (!m) break
        const indentText = m[1] ?? ''
        const indent = indentText.length
        const baseIndent = indentWidth(indentText)
        const marker = m[2] ?? ''
        note('mark', i, indent, indent + marker.length)
        const text = (m[3] ?? '').replace(/\r$/, '')
        const k = i
        i++
        const continuations: { line: number; text: string }[] = []
        while (i < lines.length && listGoesOn(lines, i, baseIndent)) {
          const more = (lines[i] ?? '').replace(/\r$/, '').trim()
          continuations.push({ line: i, text: more })
          i++
        }
        const lastLine = i - 1
        const at = starts
          ? {
              from: starts[k] ?? 0,
              to:
                (starts[lastLine] ?? starts[k] ?? 0) +
                (lines[lastLine] ?? '').replace(/\r$/, '').length,
            }
          : undefined
        entries.push({
          indent,
          ordered: /\d/.test(marker),
          from: starts?.[k],
          at,
          text,
          read: (t: string) => {
            const firstCol = t
              ? colOf(k, t, indent + marker.length)
              : (lines[k] ?? '').replace(/\r$/, '').length
            const children: Child[] = [...inline(t, k, firstCol)]
            for (const cont of continuations)
              children.push(
                node('br'),
                ...inline(cont.text, cont.line, colOf(cont.line, cont.text)),
              )
            return children
          },
        })
      }
      out.push(buildList(entries, orderedItems))
    } else if (image) {
      flush()
      if (spans) {
        const open = colOf(i, '![')
        const alt = image[1] ?? ''
        const close = open + 2 + alt.length
        note('mark', i, open, open + 2)
        note('image', i, open + 2, close)
        note('mark', i, close, close + 2)
        note('url', i, close + 2, close + 2 + (image[2] ?? '').length)
        note('mark', i, close + 2 + (image[2] ?? '').length, close + 3 + (image[2] ?? '').length)
      }
      out.push(
        node('img', [
          ['src', str(image[2] ?? '')],
          ['alt', str((image[1] ?? '').replace(/\\([\\[\]])/g, '$1'))],
        ]),
      )
      i++
    } else {
      // A backslash before a mark at the head of a line keeps the line a paragraph.
      if (!para.length) paraAt = i
      para.push(line)
      i++
    }
    const last = out.at(-1)
    if (last && !last.at) mark(first, i)
  }
  flush()
  return out

  /**
   * A table row's marks: each `|` that parts its cells and each cell's marks, split as the table
   * reads the row (`rowParts`), or the whole of the table's `delimiter` row (TBL-001).
   */
  function tableMarks(line: string, k: number, delimiter: boolean, header: boolean) {
    const row = line.trim()
    const lead = line.length - line.trimStart().length
    if (delimiter) return note('mark', k, lead, lead + row.length, true)
    const { cells, open, close } = rowParts(row)
    if (open !== undefined) note('mark', k, lead + open, lead + open + 1, true)
    cells.forEach((cell, n) => {
      const t = cell.text.trim()
      if (header) note('heading', k, lead + cell.at, lead + cell.at + cell.text.length, true)
      if (t) inline(t, k, lead + cell.at + cell.text.indexOf(t))
      const end = lead + cell.at + cell.text.length
      if (n < cells.length - 1 || close !== undefined) note('mark', k, end, end + 1, true)
    })
  }
}

/** Visual indent width where a tab counts as one two-space Koma step. */
function indentWidth(lead: string): number {
  let width = 0
  for (const ch of lead) width += ch === '\t' ? 2 : 1
  return width
}

/**
 * Whether `lines[i]` continues the current list item at `baseIndent` as a hard line break
 * inside the same `<li>` (LANG-011): non-blank, indented at least two spaces past the item's
 * own indent, and not opening a nested list or another Markdown block.
 */
function listGoesOn(lines: readonly string[], i: number, baseIndent: number): boolean {
  const raw = (lines[i] ?? '').replace(/\r$/, '')
  const trimmed = raw.trim()
  if (!trimmed) return false
  const lead = /^[ \t]*/.exec(raw)?.[0] ?? ''
  if (indentWidth(lead) < baseIndent + 2) return false
  return !(
    LIST.test(raw) ||
    RULE.test(raw) ||
    fenceOpen(raw) ||
    trimmed === '$$' ||
    /^\$\$(.+)\$\$$/.test(trimmed) ||
    /^#{1,6}\s/.test(trimmed) ||
    trimmed.startsWith('>') ||
    DEFINITION.test(raw) ||
    footnoteDefinition(trimmed) ||
    /^!\[((?:\\.|[^\\\]])*)\]\(([^)\s]+)\)$/.test(trimmed) ||
    tableAt(lines, i)
  )
}
