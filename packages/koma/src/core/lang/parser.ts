import { groupPages } from './ast/pages'
import { type Point, positionIndex } from './ast/position'
import type {
  AstChild,
  AstDiagnostic,
  AstDocument,
  AstElement,
  AstListItem,
  AstMemo,
  AstNotes,
  AstSettings,
  AstSourceLineKind,
  AstTag,
  AstToken,
} from './ast/tree'
import { lineFeeds } from './format/line-feeds'
import { type Line, type Scan, scanLines } from './parser/lines'
import { memoAttributes } from './parser/memo-attributes'
import { memoOpener } from './parser/memo-lines'
import { noteAttributes } from './parser/note-attributes'
import { ATTRIBUTE_ASSIGNMENT, SELECTOR_PART, type Tag } from './parser/tag'
import { isValueList, readValueList, type ValueListItem, valueKind } from './parser/value-kinds'
import { yamlBlocks } from './parser/yaml-blocks'

/**
 * Parse the written source into an initial unist-compatible concrete syntax tree.
 * It describes only authored syntax: no layout, generated nodes or theme resolution.
 * Markdown bodies remain raw until their syntax is represented without losing ranges.
 */
export function parseKoma(source: string): AstDocument {
  return readSyntax(source).tree
}

/** One authored revision: its scan and tree, shared by the deck and concrete-syntax consumers. */
export interface SourceAnalysis {
  readonly source: string
  readonly scanned: Scan
  /** Built at most once for this revision; the deck is read from it (LANG-013). */
  readonly tree: AstDocument
}

export function analyzeSource(written: string): SourceAnalysis {
  const source = lineFeeds(written)
  const scanned = scanLines(source)
  let tree: AstDocument | undefined
  return {
    source,
    scanned,
    get tree() {
      tree ??= readSyntax(source, scanned).tree
      return tree
    },
  }
}

/** YAML and scanner recovery diagnostics, not full semantic checks or Markdown diagnostics. */
export function parseWithDiagnostics(written: string): {
  tree: AstDocument
  diagnostics: AstDiagnostic[]
} {
  const source = lineFeeds(written)
  const { tree, scanned, locations } = readSyntax(source)
  const diagnostics: AstDiagnostic[] = []
  const lines = new Map(scanned.lines.map((line) => [line.index + 1, line]))
  for (const block of yamlBlocks(source, scanned.lines)) {
    for (const problem of block.parsed.problems) {
      const line = lines.get(problem.line)
      const offset = Math.min(
        line?.to ?? source.length,
        (line?.from ?? source.length) + problem.column - 1,
      )
      diagnostics.push({
        code: problem.code === 'DUPLICATE_KEY' ? 'duplicate-setting' : 'bad-yaml',
        level: 'error',
        position: locations.range(offset, offset),
        detail: problem.message,
      })
    }
  }
  for (const line of scanned.lines) {
    if (
      (line.kind === 'page' || line.kind === 'front') &&
      /^\ufeff?(?:[+]{3,}|={3,}|-{3,})[ \t]+\S/.test(line.text)
    )
      diagnostics.push({
        code: 'delimiter-text-reserved',
        level: 'warning',
        position: locations.range(line.from, line.to),
      })
    if (line.kind === 'notes' && line.edge === 'open')
      for (const { code, from, to } of noteAttributes(line.text, line.from).findings)
        diagnostics.push({ code, level: 'warning', position: locations.range(from, to) })
    if (line.kind === 'memo' && line.edge === 'open')
      for (const { code, from, to } of memoAttributes(line.text, line.from).findings)
        diagnostics.push({ code, level: 'warning', position: locations.range(from, to) })
    const code =
      line.kind === 'text'
        ? line.finding
        : line.kind === 'blocked' && line.from === line.block.from
          ? line.code
          : undefined
    if (code)
      diagnostics.push({
        code,
        level:
          line.kind === 'blocked'
            ? 'error'
            : code === 'missing-colon' ||
                code === 'unclosed-element' ||
                code === 'unclosed-settings'
              ? 'error'
              : code === 'dashes-not-rule' || code === 'tab-indent'
                ? 'warning'
                : 'note',
        position: locations.range(line.from, line.kind === 'blocked' ? line.block.to : line.to),
      })
  }
  diagnostics.sort((a, b) => a.position.start.offset - b.position.start.offset)
  return { tree, diagnostics }
}

/** A line's kind as a source line. The scanner pairs every element line, which becomes an element. */
function sourceLineKind(kind: Line['kind']): AstSourceLineKind {
  if (kind === 'one' || kind === 'open' || kind === 'close')
    throw Error(`Internal scanner left an element line (${kind}) outside an element`)
  return kind
}

function readSyntax(written: string, scanned = scanLines(written)) {
  const source = lineFeeds(written)
  const locations = positionIndex(source, scanned.lines)
  const root: AstDocument = {
    type: 'root',
    children: [],
    position: locations.range(0, source.length),
    data: { openFence: scanned.openFence },
  }
  const stack: AstElement[] = []
  const add = (node: AstChild) => (stack.at(-1)?.children ?? root.children).push(node)
  /** An attribute assignment written at `start`, as a tag token (KAST-001, KAST-003). */
  const assignment = (
    value: string,
    start: number,
    match: RegExpExecArray,
    point: (offset: number) => Point,
  ): AstToken => {
    const position = { start: point(start), end: point(start + value.length) }
    const separator = (match[1] ?? '').length
    const raw = match[2] ?? ''
    const list = isValueList(raw) ? readValueList(raw) : undefined
    // Each item placed where it is written, after the key and its `=` (KAST-003).
    const items = (written: readonly ValueListItem[]): AstListItem[] =>
      written.map((item) => {
        const from = start + separator + 1 + item.at
        return {
          valueKind: item.kind,
          value: item.value,
          position: { start: point(from), end: point(from + item.value.length) },
          ...(item.items ? { items: items(item.items) } : {}),
        }
      })
    return {
      type: 'tagToken',
      value,
      position,
      kind: 'attributeAssignment',
      separator,
      valueKind: valueKind(raw),
      ...(list && 'items' in list ? { items: items(list.items) } : {}),
    }
  }
  const tagOf = (tag: Tag, bracket: number, point: (offset: number) => Point): AstTag => ({
    type: 'elementTag',
    position: {
      start: point(bracket + 1),
      end: point(bracket + 1 + (tag.colon ? tag.contentAt : tag.end)),
    },
    children: tag.tokens
      .filter((token) => token.t !== '')
      .map((token, index): AstToken => {
        const start = bracket + 1 + token.at
        const position = { start: point(start), end: point(start + token.t.length) }
        const common = { type: 'tagToken' as const, value: token.t, position }
        if (index === 0 || SELECTOR_PART.test(token.t)) return { ...common, kind: 'selector' }
        const match = ATTRIBUTE_ASSIGNMENT.exec(token.t)
        if (!match) return { ...common, kind: 'bareWord' }
        return assignment(token.t, start, match, point)
      }),
  })
  const raw = (from: number, to: number, point: (offset: number) => Point) => {
    if (to > from)
      add({
        type: 'raw',
        value: source.slice(from, to),
        position: { start: point(from), end: point(to) },
      })
  }
  const simpleLines = !source.includes('\r')
  // Scanner-owned closing fences distinguish YAML from a page with no settings,
  // including blocks that begin with comments or contain only blank lines.
  const settingsStarts = new Set<number>()
  let opening: number | undefined
  for (const line of scanned.lines) {
    if (line.kind === 'page' || (line.kind === 'front' && line.edge === 'open'))
      opening = line.index
    if (line.kind === 'front' && line.edge === 'close' && opening !== undefined) {
      settingsStarts.add(opening)
      opening = undefined
    }
  }
  let settings: AstSettings | undefined
  let notes: AstNotes | undefined
  let memo: AstMemo | undefined
  for (const line of scanned.lines) {
    if (line.kind === 'memo') {
      if (line.block) {
        const tokens = memoOpener(line.text.replace(/^\ufeff/, '')) ?? []
        const shift = line.text.startsWith('\ufeff') ? 1 : 0
        memo = {
          type: 'memo',
          attributes: tokens.map((token) =>
            assignment(
              token.t,
              line.from + shift + token.at,
              ATTRIBUTE_ASSIGNMENT.exec(token.t) as RegExpExecArray,
              locations.point,
            ),
          ),
          body: locations.range(line.block.body.from, line.block.body.to),
          closed: line.block.closed,
          children: [],
          position: locations.range(line.block.from, line.block.to),
        }
        add(memo)
      }
      if (!memo) throw Error('Internal scanner produced orphaned memo content')
      const to = Math.min(line.to, memo.position.end.offset)
      memo.children.push({
        type: 'sourceLine',
        kind: 'memo',
        value: source.slice(line.from, to),
        position: locations.range(line.from, to),
        data: { line },
      })
      continue
    }
    memo = undefined
    if (line.kind === 'notes') {
      if (line.block) {
        notes = {
          type: 'notes',
          body: locations.range(line.block.body.from, line.block.body.to),
          closed: line.block.closed,
          children: [],
          position: locations.range(line.block.from, line.block.to),
        }
        add(notes)
      }
      if (!notes) throw Error('Internal scanner produced orphaned note content')
      // The final CR is a line ending outside the authored notes span.
      const to = Math.min(line.to, notes.position.end.offset)
      notes.children.push({
        type: 'sourceLine',
        kind: 'notes',
        value: source.slice(line.from, to),
        position: locations.range(line.from, to),
        data: { line },
      })
      continue
    }
    notes = undefined
    const point = simpleLines
      ? (offset: number): Point => ({
          line: line.index + 1,
          column: offset - line.from + 1,
          offset,
        })
      : locations.point
    if (settingsStarts.has(line.index) && (line.kind === 'page' || line.kind === 'front')) {
      settings = {
        type: 'settings',
        scope: line.kind === 'page' || line.of === 'page' ? 'page' : 'document',
        body: locations.range(
          Math.min(source.length, line.to + 1),
          Math.min(source.length, line.to + 1),
        ),
        children: [],
        position: locations.range(line.from, line.to),
      }
      add(settings)
    }
    if (settings) {
      settings.children.push({
        type: 'sourceLine',
        kind: sourceLineKind(line.kind),
        value: source.slice(line.from, line.to),
        ...(line.kind === 'setting' ? { settingValueAt: line.valueAt } : {}),
        position: locations.range(line.from, line.to),
        data: { line },
      })
      if (line.kind === 'front' && line.edge === 'close') {
        settings.body.end = locations.point(line.from)
        settings.position.end = locations.point(line.to)
        settings = undefined
      }
      continue
    }
    if (line.kind === 'one') {
      const element: AstElement = {
        type: 'element',
        tagName: line.tag.name,
        position: { start: point(line.bracket), end: point(line.close + 1) },
        children: [tagOf(line.tag, line.bracket, point)],
        data: { line },
      }
      if (line.content.to > line.content.from)
        element.children.push({
          type: 'raw',
          value: source.slice(line.content.from, line.content.to),
          position: { start: point(line.content.from), end: point(line.content.to) },
        })
      add(element)
    } else if (line.kind === 'open') {
      const element: AstElement = {
        type: 'element',
        tagName: line.tag.name,
        position: { start: point(line.bracket), end: point(line.bracket) },
        children: [tagOf(line.tag, line.bracket, line.tagEnd ? locations.point : point)],
        opening: locations.range(line.from, line.tagEnd?.to ?? line.to),
        data: { line },
      }
      add(element)
      stack.push(element)
      if (line.content)
        raw(line.content.from, line.content.to, line.tagEnd ? locations.point : point)
    } else if (line.kind === 'close' && stack.length) {
      if (!line.closesAttributeLine) raw(line.from, line.bracket, point)
      const element = stack.pop()
      if (element) {
        element.position.end = point(line.bracket + 1)
        element.closing = {
          position: locations.range(line.from, line.to),
          bracket: line.bracket,
          inline: !!line.inline,
        }
        element.data.close = line
      }
      raw(line.bracket + 1, line.to, point)
    } else {
      add({
        type: 'sourceLine',
        kind: sourceLineKind(line.kind),
        value: source.slice(line.from, line.to),
        ...(line.kind === 'text' && line.finding ? { finding: line.finding } : {}),
        ...(line.kind === 'fenced' ? { fence: line.fence } : {}),
        position: { start: point(line.from), end: point(line.to) },
        data: { line },
      })
    }
  }
  // Scanner only emits a structural opener when it can find its closer.
  if (stack.length) throw Error('Internal scanner produced an unclosed structural element')
  groupPages(source, root, scanned.lines, locations)
  return { tree: root, scanned, locations }
}
