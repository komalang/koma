/**
 * What is said of one page once it is read and built: a time in its notes, and what its
 * elements hold that does not read (LANG-011, LANG-029, TBL-007).
 */

import type { AstPage, AstSettings } from '../../ast/tree'
import type { Finding } from '../../core'
import { readInlineTextStyle } from '../../css/element-style'
import type { Line } from '../../parser/lines'
import type { YamlBlock } from '../../parser/yaml-blocks'
import { attr, isElement, type Node, type Source, text, walk } from '../../tree'
import { readCrop } from '../elements/crop'
import type { Say } from '../project-common'
import { readTableWidths, tableColumns, wrappedTable } from '../tables/table-widths'
import { firstNotesLine, moveTimeFix, notesTimeLine, spellClock } from './talk-time'

/**
 * A page's first notes line that reads like a time sum (`0:59 + 0:04 = 1:03`) when the page plans
 * no `duration:` (LANG-029): a note, with the one change that moves it into `duration:`. The
 * notes are never read as the page's time; the change is only offered.
 */
export function notesTime(
  src: string,
  p: {
    /** The page's source range. */
    range: Source
    /** Its first notes. */
    notes: Source | undefined
    /** Whether its settings plan a `duration:`. */
    planned: boolean
    authored: AstPage
  },
  /** Its settings blocks. */
  blocks: readonly YamlBlock[],
): Finding[] {
  const { range, notes } = p
  if (!range || !notes || !/"""[ \t]*\r?$/.test(src.slice(notes.body.to, notes.to))) return []
  const within = (at: number) => at >= range.from && at < range.to
  const block = blocks.find((b) => b.of === 'page' && within(b.bodyFrom))
  if (p.planned || block?.parsed.entries?.some((e) => e.key === 'duration')) return []
  const line = firstNotesLine(src, notes.body)
  const seconds = line && notesTimeLine(line.text)
  if (!line || seconds === undefined) return []
  // The page's settings block ends on its closing `---` line.
  const close = p.authored.children
    .find((node): node is AstSettings => node.type === 'settings' && node.scope === 'page')
    ?.children.at(-1)?.position.start
  // A block the line-based writer cannot add to safely gets no change (LANG-021).
  const writable =
    !block || !(block.parsed.flowRoot || block.parsed.hasReferences || block.parsed.problems.length)
  const blank = /^(?:[ \t]*\r?\n)*/.exec(src.slice(range.body.from))?.[0].length ?? 0
  const start = range.body.from + blank
  const contentStart = start === 0 && src.startsWith('\ufeff') ? 1 : start
  const fix =
    writable && (!block || close)
      ? moveTimeFix(src, {
          ...(close ? { settingsClose: close.offset } : {}),
          contentStart,
          notes,
          line,
          seconds,
        })
      : undefined
  return [
    {
      level: 'note',
      code: 'notes-time',
      line: src.slice(0, line.from).split('\n').length,
      detail: spellClock(seconds),
      range: { from: line.from, to: line.to },
      ...(fix ? { fix } : {}),
    },
  ]
}

/**
 * Line label content and placement checks (INS-017, INS-018):
 * - Paragraph children (`p`) are drawn as the line's label; footnote definitions (`fn`) become
 *   page footnotes (LANG-024). Any other child (lists, headings, tables, images, child elements,
 *   code blocks, quotes) is not drawn and reported as `line-label-content` (warning).
 * - `label-at` or `label-side` on a line without paragraph label text has no effect and is
 *   reported as `label-at-unused` (note) with a single fix that removes them.
 */
export function lineLabels(root: Node, src: string, findings: Finding[]): void {
  walk(root, (n) => {
    if (!isElement(n) || text(n, 'name') !== 'line' || n.line === undefined) return
    let hasLabelText = false
    for (const child of n.children) {
      if (typeof child === 'string') {
        if (child.trim()) hasLabelText = true
        continue
      }
      if (child.head === 'fn') continue
      if (child.head === 'p') {
        if (child.children.some((part) => (typeof part === 'string' ? part.trim() : true)))
          hasLabelText = true
        continue
      }
      const range = child.src
        ? { from: child.src.from, to: child.src.to }
        : child.at
          ? { from: child.at.from, to: child.at.to }
          : { ...n.src.body }
      findings.push({
        level: 'warning',
        code: 'line-label-content',
        line: child.line ?? n.line,
        range,
      })
    }
    const hasAt = attr(n, 'label-at') !== undefined
    const hasSide = attr(n, 'label-side') !== undefined
    if (!hasLabelText && (hasAt || hasSide)) {
      const headText = src.slice(n.src.head.from, n.src.head.to)
      const cleaned = headText.replace(
        /[ \t]+label-(?:at|side)=(?:"(?:\\.|[^"\\])*"|[^\s\]]+)/g,
        '',
      )
      findings.push({
        level: 'note',
        code: 'label-at-unused',
        line: n.line,
        range: { ...n.src.head },
        ...(cleaned !== headText
          ? { fix: { from: n.src.head.from, to: n.src.head.to, insert: cleaned } }
          : {}),
      })
    }
  })
}

/** A line written as a lone `:` defines nothing (LANG-011): its removal is offered. */
export function emptyDefinition(line: Line, src: string): Finding {
  const from = line.from === 0 && src.charCodeAt(0) === 0xfeff ? 1 : line.from
  const end = src.startsWith('\r\n', line.to)
    ? line.to + 2
    : src[line.to] === '\n'
      ? line.to + 1
      : line.to
  return {
    code: 'empty-definition',
    level: 'warning',
    line: line.index + 1,
    range: { from, to: line.to },
    fix: { from, to: end, insert: '' },
  }
}

/**
 * A table's `widths=` (TBL-007): ratios that are not positive numbers are said, and so are
 * ratios that do not name each column of a Markdown table it wraps once. A CSV table's columns
 * are counted where the CSV is read (`koma check --layout`).
 */
export function checkTables(root: Node, say: Say) {
  walk(root, (n) => {
    if (!isElement(n) || text(n, 'name') !== 'table' || n.line === undefined) return
    if (attr(n, 'widths') === undefined) return
    const widths = readTableWidths(text(n, 'widths'))
    const wrapped = wrappedTable(n)
    if (!widths || (wrapped && widths.length !== tableColumns(wrapped)))
      say('warning', 'bad-value', n.line, 'widths')
  })
}

/** A figure's `crop` that does not read as one (LANG-004, 7m). */
export function checkCrops(root: Node, say: Say) {
  walk(root, (n) => {
    if (!isElement(n) || text(n, 'name') !== 'figure' || n.line === undefined) return
    if (attr(n, 'crop') === undefined) return
    if (!readCrop(text(n, 'crop'))) say('warning', 'bad-value', n.line, 'crop')
  })
}

/**
 * A heading written with two marks or more (LANG-011, LANG-017): read as a heading, one level
 * deeper for each mark, and said as a note with the one change that writes it with `#`. Only
 * that change, when chosen, rewrites the marks.
 */
export function deepHeadings(root: Node, src: string, findings: Finding[]) {
  // Lines are counted on from the last heading said, as headings come in source order.
  let counted = 0
  let line = 1
  walk(root, (n) => {
    // Presenter notes are CommonMark, read on their own (LANG-029).
    if (n.head === 'container' && text(n, 'role') === 'notes') return false
    if (n.head !== 'h' || !n.at) return undefined
    const marks = /#{2,6}/.exec(src.slice(n.at.from, n.at.to))
    if (!marks || marks.index === undefined) return undefined
    const from = n.at.from + marks.index
    // The marks are the line's first characters after its indent and any quote marks.
    if (!/^[\s>\ufeff]*$/.test(src.slice(n.at.from, from))) return undefined
    const to = from + marks[0].length
    if (from < counted) {
      counted = 0
      line = 1
    }
    for (
      let at = src.indexOf('\n', counted);
      at !== -1 && at < from;
      at = src.indexOf('\n', at + 1)
    )
      line++
    counted = from
    findings.push({
      level: 'note',
      code: 'deep-heading',
      line,
      detail: marks[0],
      range: { from, to },
      fix: { from, to, insert: '#' },
    })
    return undefined
  })
}

/** `[@key]` citations (LANG-011). */
const CITATION = /\[@[^\]\s]+[^\]\n]*\]/
/** One supported span attribute, as the inline reader takes it (LANG-011). */
const SPAN_ATTR = String.raw`(?:\.[\p{L}\p{N}_-]+|style="(?:\\[^\r\n]|[^"\\\r\n])*")`
/** A span whose text is empty or only spaces: kept as written text (LANG-011). */
const EMPTY_SPAN = new RegExp(
  String.raw`\[[^\S\r\n]*\]\{[ \t]*${SPAN_ATTR}(?:[ \t]+${SPAN_ATTR})*[ \t]*\}`,
  'gu',
)
/**
 * Text kept from written forms reserved for later, or from spans with no text: shown as written,
 * and said (LANG-011).
 */
export function reservedInline(root: Node, src: string, findings: Finding[]) {
  const opaque = new Set(['pre', 'code', 'eq', 'math', 'raw'])
  const searched = new Map<string, number>()
  const visit = (
    n: Node,
    line: number | undefined,
    span: { from: number; to: number } | undefined,
  ) => {
    if (opaque.has(n.head)) return
    const at = n.line ?? line
    const style = n.head === 'span' ? text(n, 'style') : undefined
    if (style !== undefined && at !== undefined) {
      for (const problem of readInlineTextStyle(style).problems)
        findings.push({
          level: 'warning',
          code: 'bad-value',
          line: at,
          detail: problem,
          ...(n.at?.body ? { range: { from: n.at.from, to: n.at.body.from } } : {}),
        })
    }
    const within = n.src ? { from: n.src.from, to: n.src.to } : span
    for (const child of n.children) {
      if (typeof child !== 'string') {
        visit(child, at, within)
        continue
      }
      // Each form starts with its own character: text without it is not searched (SRC-004).
      if (child.includes('[@')) report('citation-unsupported', CITATION.exec(child)?.[0])
      if (child.includes(']{'))
        for (const empty of child.matchAll(EMPTY_SPAN)) report('empty-span', empty[0])
    }
    function report(code: 'citation-unsupported' | 'empty-span', found: string | undefined) {
      if (!found || at === undefined) return
      // The written place of the run, after any earlier report of the same characters.
      const key = `${within?.from}:${found}`
      const start = within ? src.indexOf(found, searched.get(key) ?? within.from) : -1
      const range =
        within && start >= 0 && start < within.to
          ? { from: start, to: start + found.length }
          : undefined
      if (range) searched.set(key, range.to)
      // `\{` is a written brace (LANG-011).
      if (range && src[range.from - 1] === '\\') return
      // Only brackets written as read: an escaped `\]` is not a span's close.
      if (code === 'empty-span' && !range) return
      findings.push({
        level: 'warning',
        code,
        line: at,
        detail: found,
        ...(range ? { range } : {}),
      })
    }
  }
  visit(root, undefined, undefined)
}
