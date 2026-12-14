/**
 * The formatter of Koma text (LANG-019): writes structure lines and safe structural payload margins in the standard form. Run only when asked, on the whole text or on the komas a selection touches.
 *
 * - A one-line koma with content ends its tag with `:` (LANG-005). An empty one ends `:]`, with
 *   no space; one whose tag has a `key=value` attribute is never kept on one line when it has
 *   content: its tag line ends at `:`, its content is indented one level and `]` closes below.
 * - A tag's words, and a page line's, are one space apart; `:` sits on the tag's last word and
 *   one space comes before the content.
 * - Bracket structure lines use two spaces per nesting level, preserving relative Markdown indentation.
 * - Structure lines end without spaces.
 * - A comment has one space after its `;` (`; comment`); an empty `;` line stays as it is.
 *
 * Every page break `+++` has one empty line before and after it, its page's YAML included, and
 * page YAML openings have one preceding empty line, except at the file start. A closed notes
 * block has one empty line before its opening `"""` and after its closing one.
 * Display math written on one line, `$$ x $$`, becomes `$$`, the formula and `$$` on three
 * lines at the line's margin, the formula as written (LANG-019).
 * Multiline prose receives its missing structural margin only when the reader confirms identical
 * meaning. Comments, code, math and blank lines are protected, as is anything inside
 * a tag's words. A bracket line that reads as text (LANG-006) is left as written and reported.
 */

import type { Finding } from './core'
import { bodyIndentation, spacedComment } from './format/format-body'
import { lineFeeds, mostUsedEnding } from './format/line-feeds'
import { orderTagWords } from './parser/attribute-order'
import { type Line, SAID_AS_TEXT, scanLines } from './parser/lines'
import {
  ATTRIBUTE_ASSIGNMENT,
  formatTagToken,
  joinedSelector,
  SELECTOR,
  SELECTOR_PART,
  type Tag,
} from './parser/tag'
import { meaningApartFromOrder as meaning } from './semantics/meaning'
import { pageSpacing } from './semantics/pages/page-spacing'
import { tableSpacing } from './semantics/tables/table-spacing'
import { readWritten, type TextChange } from './text'
import { isElement, type Node, walk } from './tree'

export interface Formatted {
  /** Disjoint structural and delimiter changes, in source order. */
  changes: TextChange[]
  /** What was left as written because it does not read as structure. */
  skipped: Finding[]
  /** Whether settings, a reserved block or notes that cannot be read were among them. */
  held: boolean
}

/** Order a tag's words without moving any key whose order affects the tag's meaning. */
function formattedTagWords(tag: Tag): readonly string[] {
  const words = tag.tokens.map((token) => formatTagToken(token.t))
  const [first, ...rest] = words
  const match = first && SELECTOR.exec(first)
  if (!first || !match) return words
  const keys = [
    ...(tag.id ? ['id'] : []),
    ...(tag.classes.length ? ['class'] : []),
    ...tag.attrs.map(([key]) => key),
  ]
  if (
    tag.bareWords.length ||
    keys.includes('name') ||
    keys.includes('role') ||
    new Set(keys).size !== keys.length
  )
    return words
  const attributes = rest.filter((part) => !SELECTOR_PART.test(part))
  return [
    ...(match[1] ? [match[1]] : []),
    ...(tag.id ? [`#${tag.id}`] : []),
    ...tag.classes.map((part) => `.${part}`),
    ...orderTagWords([first, ...attributes]).slice(1),
  ]
}

const tagWords = (tag: Tag): string => formattedTagWords(tag).join(' ')

/** A tag held for its joined first word (retired in 0.2, LANG-004), left as written. */
const joinedLine = (tag: Tag): boolean => !!tag.tokens[0] && !!joinedSelector(tag.tokens[0].t)

/** The standard form of a structure line, or null for a line the formatter leaves alone. */
function standard(src: string, line: Line): string | null {
  switch (line.kind) {
    case 'setting':
      return line.text
    case 'front':
    case 'page':
      return line.text.replace(/^(\ufeff?)([=+-])\2{2,}/, (_all, bom, mark) => bom + mark.repeat(3))
    case 'open':
      // An opener held for its missing `:` (LANG-006) is left as written, like a text line.
      return line.content || line.missing || joinedLine(line.tag)
        ? null
        : `[${tagWords(line.tag)}${line.tag.colon ? ':' : ''}`
    case 'close':
      return line.inline ? null : ']'
    case 'one': {
      // A joined tag is held (LANG-004): its fix, not tidying, writes the standard form.
      if (joinedLine(line.tag)) return null
      // Content of spaces only is no content: the element is empty and ends `:]`.
      const written = src.slice(line.content.from, line.content.to)
      const content = written.trim() === '' ? '' : written
      const colon = line.tag.colon || content !== '' ? ':' : ''
      const tag = tagWords(line.tag)
      return `[${tag}${colon}${content ? ` ${content}` : ''}]`
    }
    default:
      return null
  }
}

/** A text line that is only display math on one line: `$$ x $$` (LANG-019). */
const ONE_LINE_MATH = /^([ \t]*)\$\$(.*\S.*)\$\$[ \t]*$/

/**
 * A text line holding only display math, `$$ x $$`, written as `$$`, the formula and `$$`, each on
 * a line of its own at the line's margin, given at least `margin` spaces. Null for any other line.
 */
function displayMathLines(text: string, margin: number, newline: string): string | null {
  const cr = text.endsWith('\r') ? '\r' : ''
  const written = ONE_LINE_MATH.exec(cr ? text.slice(0, -1) : text)
  const formula = written?.[2]?.trim()
  if (!written || !formula || formula.includes('$$')) return null
  const lead = written[1] ?? ''
  const spaces = /^ */.exec(lead)?.[0].length ?? 0
  const at = ' '.repeat(Math.max(0, margin - spaces)) + lead
  return `${at}$$${newline}${at}${formula}${newline}${at}$$${cr}`
}

/**
 * Which lines a selection formats: every line it touches, widened to the whole of each koma
 * that holds one of them, so a koma is never half formatted.
 */
function linesIn(lines: readonly Line[], range: { from: number; to: number }): Set<number> {
  const picked = new Set<number>()
  for (const line of lines)
    if (line.from <= range.to && range.from <= line.to) picked.add(line.index)
  const open: number[] = []
  for (const line of lines) {
    if (line.kind === 'page') open.length = 0
    else if (line.kind === 'open') open.push(line.index)
    else if (line.kind === 'close') {
      const first = open.pop()
      if (first === undefined) continue
      const touched = [...picked].some((i) => first <= i && i <= line.index)
      if (touched) for (let i = first; i <= line.index; i++) picked.add(i)
    }
  }
  return picked
}

/**
 * Closure lookahead is page-local: indenting a complete child can make an unfinished parent
 * read as closed on the next scan. Keep bracket lines on that page byte-for-byte, even when
 * only a child is selected. Other pages and the page's settings remain independently editable.
 */
function unfinishedPages(lines: readonly Line[]): Set<number> {
  const protectedPages = new Set<number>()
  let page = 0
  for (const line of lines) {
    if (line.kind === 'page') page++
    if (line.kind === 'text' && line.finding === 'unclosed-element') protectedPages.add(page)
  }
  return protectedPages
}

/**
 * One empty line before a closed notes block's or memo's opening line and after its closing one,
 * like a page break (LANG-019, LANG-048); none inside it, at the file's start or end, or around one
 * not closed. Extra authored blank lines stay; a blank that changes what the page reads is not added.
 */
function noteSpacing(
  src: string,
  lines: readonly Line[],
  picked: Set<number> | null,
  uncertain: (position: number) => boolean,
): TextChange[] {
  const candidates: TextChange[] = []
  const eolOf = (line: Line) => (line.text.endsWith('\r') ? '\r\n' : '\n')
  let closed = false
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (line?.kind !== 'notes' && line?.kind !== 'memo') continue
    if (line.edge === 'open') closed = !!line.block?.closed
    if (!closed || line.edge === 'body' || uncertain(line.from)) continue
    if (picked && !picked.has(line.index)) continue
    if (line.edge === 'open') {
      const previous = lines[i - 1]
      if (!previous?.text.trim() || previous.kind === 'blocked') continue
      candidates.push({ from: line.from, to: line.from, insert: eolOf(previous) })
    } else {
      const next = lines[i + 1]
      if (!next?.text.trim() || next.kind === 'blocked') continue
      candidates.push({ from: next.from, to: next.from, insert: eolOf(line) })
    }
  }
  if (!candidates.length) return []
  const before = meaning(src)
  if (before === meaning(applyChanges(src, candidates))) return candidates
  return candidates.filter((change) => before === meaning(applyChanges(src, [change])))
}

/** Formats Koma text, or only the komas `range` touches; the text itself is not changed. */
function formatStructure(src: string, range?: { from: number; to: number }): Formatted {
  const { lines, openFence } = scanLines(src)
  const authored = new Map<number, Node>()
  const read = readWritten(src)
  const said = read.findings
  walk(read.tree, (node) => {
    if (isElement(node)) authored.set(node.src.from, node)
  })
  const picked = range ? linesIn(lines, range) : null
  const protectedPages = unfinishedPages(lines)
  // An unfinished element protects only the remainder of its own page. The
  // explicit page marker prevents a later closing bracket from belonging to it.
  const uncertainRanges: { from: number; to: number }[] = []
  let uncertainFrom: number | undefined
  for (const line of lines) {
    if (line.kind === 'page' && uncertainFrom !== undefined) {
      uncertainRanges.push({ from: uncertainFrom, to: line.from })
      uncertainFrom = undefined
    }
    if (line.kind === 'text' && line.finding === 'unclosed-element') uncertainFrom ??= line.from
  }
  if (uncertainFrom !== undefined) uncertainRanges.push({ from: uncertainFrom, to: Infinity })
  const uncertain = (position: number) =>
    uncertainRanges.some(({ from, to }) => from <= position && position < to)
  const changes: TextChange[] = pageSpacing(src, lines).filter(
    (change) =>
      !uncertain(change.from) &&
      (!picked || lines.some((line) => line.from === change.to && picked.has(line.index))),
  )
  // Blank after a settings-free page marker or a completed page YAML block.
  // A still-open YAML block is never repaired or reinterpreted by formatting.
  const spacingInsertions = new Set(
    changes.filter((change) => change.from === change.to).map((change) => change.from),
  )
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i],
      next = lines[i + 1]
    if (!line || !next?.text.trim() || uncertain(next.from)) continue
    if (line.kind !== 'page' && !(line.kind === 'front' && line.edge === 'close')) continue
    // A still-open settings block after its marker is left as written.
    if (line.kind === 'page' && next.kind === 'blocked' && next.code === 'unclosed-settings')
      continue
    if (picked && !picked.has(line.index) && !picked.has(next.index)) continue
    const eol = line.text.endsWith('\r') ? '\r\n' : '\n'
    if (!spacingInsertions.has(next.from)) {
      spacingInsertions.add(next.from)
      changes.push({ from: next.from, to: next.from, insert: eol })
    }
  }
  for (const change of noteSpacing(src, lines, picked, uncertain))
    if (!spacingInsertions.has(change.from)) {
      spacingInsertions.add(change.from)
      changes.push(change)
    }
  const inlineSplits: TextChange[] = []
  const mathSplits: TextChange[] = []
  const newline = src.includes('\r\n') ? '\r\n' : '\n'
  const skipped: Finding[] = []
  let held = false
  let depth = 0
  let page = 0
  for (const line of lines) {
    if (line.kind === 'page') {
      depth = 0
      page++
    }
    if (line.kind === 'close') depth = Math.max(0, depth - 1)
    const indent = ' '.repeat(depth * 2)
    if (line.kind === 'open') depth++
    if (picked && !picked.has(line.index)) continue
    if (line.kind === 'blocked') {
      held = true
      if (!skipped.some((f) => f.code === line.code && f.range?.from === line.block.from))
        skipped.push({
          level: 'error',
          code: line.code,
          range: { from: line.block.from, to: line.block.to },
        })
      continue
    }
    if (line.kind === 'notes' || line.kind === 'memo') {
      if (line.block && !line.block.closed) {
        held = true
        const code = line.kind === 'notes' ? 'unclosed-notes' : 'unclosed-memo'
        skipped.push({ level: 'error', code, line: line.index + 1 })
      }
      continue
    }
    if (line.kind === 'text' && line.finding && !SAID_AS_TEXT.has(line.finding)) {
      // Levels as the linter gives them: a line that would be an element is not drawn.
      const level =
        line.finding === 'missing-colon' || line.finding === 'unclosed-element' ? 'error' : 'note'
      skipped.push({ level, code: line.finding, line: line.index + 1, detail: line.text.trim() })
      continue
    }
    if (uncertain(line.from)) continue
    // A comment at the root gets its one space after `;` here; one in an element gets it with
    // its margin (bodyIndentation), so the two never write the same line (LANG-019).
    if (line.kind === 'comment' && depth === 0) {
      const bom = line.from === 0 && line.text.startsWith('\ufeff') ? '\ufeff' : ''
      const insert = bom + spacedComment(line.text.slice(bom.length), 0)
      if (insert !== line.text) changes.push({ from: line.from, to: line.to, insert })
      continue
    }
    if (line.kind === 'open' && line.tagEnd) {
      if (line.missing || protectedPages.has(page)) continue
      const [selector, ...attrs] = formattedTagWords(line.tag)
      const continued = `${indent}  `
      const bom = line.from === 0 && line.text.startsWith('\ufeff') ? '\ufeff' : ''
      const content = line.content ? src.slice(line.content.from, line.content.to) : ''
      const end = line.tagEnd.to
      const header = [
        `${bom}${indent}[${selector ?? ''}`,
        ...attrs.map((attr) => continued + attr),
        `${continued}:`,
      ]
      if (content) header.push(continued + content)
      const closing = lines[line.tagEnd.index]
      if (closing?.kind === 'close' && closing.closesAttributeLine) header.push(`${indent}]`)
      const insert = header.join(newline) + (src[end - 1] === '\r' ? '\r' : '')
      if (insert !== src.slice(line.from, end))
        inlineSplits.push({ from: line.from, to: end, insert })
      continue
    }
    if (line.kind === 'one' && !protectedPages.has(page)) {
      const element = authored.get(line.bracket)
      const block = element?.children[0]
      const content = src.slice(line.content.from, line.content.to)
      const plain =
        element?.children.length === 1 &&
        typeof block !== 'string' &&
        block?.head === 'p' &&
        block.children.length === 1 &&
        typeof block.children[0] === 'string'
      const explicitEmpty = line.tag.colon && content.trim() === '' && line.tag.name !== 'main'
      // A tag with a `key=value` attribute keeps its content off its own line (LANG-019). A
      // line the reader has something to say about is left as written, for its author to mend.
      const attributed =
        content !== '' &&
        line.tag.tokens.some((token) => ATTRIBUTE_ASSIGNMENT.test(token.t)) &&
        !said.some(
          (f) =>
            // An attribute the language does not have changes nothing, so the line is formatted.
            // Nor does the spelling of a value (LANG-036).
            f.code !== 'unknown-attribute' &&
            f.code !== 'invalid-unquoted-scalar' &&
            ((f.range && f.range.from < line.to && f.range.to > line.from) ||
              f.line === line.index + 1),
        )
      if (element && (!plain || attributed) && !explicitEmpty) {
        const bom = line.from === 0 && line.text.startsWith('\ufeff') ? '\ufeff' : ''
        const tag = `[${tagWords(line.tag)}:`
        // Display math as content goes on its three lines at once, so one pass is enough.
        const math = displayMathLines(content, 2, '\n')
        const body = content
          ? `${newline}${math === null ? `${indent}  ${content}` : displayMathLines(content, (depth + 1) * 2, newline)}`
          : ''
        const isolated = `${tag}${content ? `\n${math ?? `  ${content}`}` : ''}\n]`
        if (meaning(src.slice(line.bracket, line.close + 1)) !== meaning(isolated)) continue
        inlineSplits.push({
          from: line.from,
          to: line.to,
          insert: `${bom}${indent}${tag}${body}${newline}${indent}]${line.text.endsWith('\r') ? '\r' : ''}`,
        })
        continue
      }
    }
    if (line.kind === 'open' && line.content && !protectedPages.has(page)) {
      const bom = line.from === 0 && line.text.startsWith('\ufeff') ? '\ufeff' : ''
      const tag = `[${tagWords(line.tag)}:`
      const element = authored.get(line.bracket)
      const content = src.slice(line.content.from, line.content.to)
      if (!element?.src) continue
      const original = src.slice(line.bracket, element.src.to)
      const rest = src.slice(line.to, element.src.to)
      const cr = line.text.endsWith('\r') ? '\r' : ''
      const math = displayMathLines(content, 2, newline)
      const isolated = `${tag}${newline}${math ?? `  ${content}`}${cr}${rest}`
      if (meaning(original) !== meaning(isolated)) continue
      inlineSplits.push({
        from: line.from,
        to: line.to,
        insert: `${bom}${indent}${tag}${newline}${displayMathLines(content, depth * 2, newline) ?? `${' '.repeat(depth * 2)}${content}`}${cr}`,
      })
      continue
    }
    if (
      line.kind === 'close' &&
      line.inline &&
      !line.closesAttributeLine &&
      !protectedPages.has(page)
    ) {
      const before = src.slice(line.from, line.bracket)
      const spaces = /^ */.exec(before)?.[0].length ?? 0
      const missing = ' '.repeat(Math.max(0, (depth + 1) * 2 - spaces))
      inlineSplits.push({
        from: line.from,
        to: line.to,
        insert: `${missing}${before}${newline}${indent}]${line.text.endsWith('\r') ? '\r' : ''}`,
      })
      continue
    }
    if (line.kind === 'text' && !line.finding && !protectedPages.has(page)) {
      const math = displayMathLines(line.text, depth * 2, newline)
      if (math !== null) {
        mathSplits.push({ from: line.from, to: line.to, insert: math })
        continue
      }
    }
    const formatted = standard(src, line)
    const structure = ['open', 'one', 'close'].includes(line.kind)
    if (structure && protectedPages.has(page)) continue
    const insert =
      formatted === null
        ? null
        : (structure && line.from === 0 && line.text.startsWith('\ufeff') ? '\ufeff' : '') +
          (structure ? indent : '') +
          formatted.replace(/\r$/, '') +
          (line.text.endsWith('\r') ? '\r' : '')
    if (insert !== null && insert !== line.text)
      changes.push({ from: line.from, to: line.to, insert })
  }
  if (inlineSplits.length) {
    const candidate = [...changes, ...inlineSplits].sort((a, b) => a.from - b.from || a.to - b.to)
    const before = meaning(src)
    if (before === meaning(applyChanges(src, candidate))) changes.push(...inlineSplits)
    else {
      // Divide failing groups to retain unrelated safe edits, with bounded whole-file parses.
      let remaining = 32
      let exhausted = false
      const take = (group: TextChange[]) => {
        if (!group.length) return
        if (remaining-- <= 0) {
          exhausted = true
          return
        }
        const trial = [...changes, ...group].sort((a, b) => a.from - b.from || a.to - b.to)
        if (before === meaning(applyChanges(src, trial))) changes.push(...group)
        else if (group.length > 1) {
          const middle = Math.floor(group.length / 2)
          take(group.slice(0, middle))
          take(group.slice(middle))
        }
      }
      take(inlineSplits)
      // An incomplete search must not produce a partially formatted document that changes
      // again on the next request. Keep the original until it can be resolved safely.
      if (exhausted) return { changes: [], skipped, held }
    }
  }
  if (openFence && !picked)
    skipped.push({
      level: 'warning',
      code: 'unclosed-fence',
      line: lines.length,
      detail: openFence,
    })
  const body = bodyIndentation(lines, picked, uncertain, protectedPages).filter(
    (change) => !mathSplits.some((math) => math.from === change.from),
  )
  if (body.length) {
    const candidate = [...changes, ...body].sort((a, b) => a.from - b.from || a.to - b.to)
    // Markdown equality alone cannot detect an indented literal becoming a Koma opener.
    // Keep all payload unchanged when the canonical whole-document reader disagrees.
    if (meaning(src) === meaning(applyChanges(src, candidate))) changes.push(...body)
  }
  // Display math on three lines, each kept only when the reader reads the same formula.
  for (const math of mathSplits) {
    const candidate = [...changes, math].sort((a, b) => a.from - b.from || a.to - b.to)
    if (meaning(src) === meaning(applyChanges(src, candidate))) changes.push(math)
  }
  // One empty line between a table's caption, table and notes (TBL-007).
  const spacing = tableSpacing(src, read.tree, range).filter(
    (gap) =>
      !uncertain(gap.from) &&
      !changes.some((change) => change.from < gap.to && gap.from < change.to),
  )
  if (spacing.length) {
    const candidate = [...changes, ...spacing].sort((a, b) => a.from - b.from || a.to - b.to)
    if (meaning(src) === meaning(applyChanges(src, candidate))) changes.push(...spacing)
  }
  changes.sort((a, b) => a.from - b.from || a.to - b.to)
  return { changes, skipped, held }
}

/**
 * Apply structural formatting (LANG-019).
 */
export function formatKoma(
  written: string,
  range?: { from: number; to: number },
  _visualMigrations = false,
): Formatted {
  return formatWritten(written, range)
}

function formatWritten(written: string, range?: { from: number; to: number }): Formatted {
  const src = lineFeeds(written)
  const formatted = formatStructure(src, range)
  // A text that ends lines with a lone CR is formatted as its LF reading, offsets unchanged;
  // the line breaks the format adds are the file's own (FMT-001).
  const ending = src === written ? '\n' : mostUsedEnding(written)
  if (ending !== '\r') return formatted
  return {
    ...formatted,
    changes: formatted.changes.map((change) => ({
      ...change,
      insert: change.insert.replace(/\r?\n/g, '\r'),
    })),
  }
}

/** Applies changes that do not overlap, given in order. */
export function applyChanges(src: string, changes: readonly TextChange[]): string {
  let out = src
  for (const c of [...changes].reverse()) out = out.slice(0, c.from) + c.insert + out.slice(c.to)
  return out
}
