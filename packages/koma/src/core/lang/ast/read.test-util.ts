import { parseKoma } from '../parser'
import { type Line, scanLines } from '../parser/lines'
import { scanYamlSources } from '../parser/yaml-blocks'
import type { CustomKomaLayouts } from '../semantics/pages/koma-layouts'
import { projectWritten, type Read, resolve } from '../text'
import type { Source } from '../tree'
import { pages } from '../tree'
import { projectAst } from './project'
import type { ProjectedLine, ProjectPart } from './scan'
import type { AstPage, AstRaw } from './tree'

/** Test support: read through the Koma AST and keep each authored page beside its projection. */
export function readThrough(source: string) {
  const syntax = parseKoma(source)
  const written = projectAst(source, syntax)
  const authored = syntax.children.filter((node) => node.type === 'page')
  const semantic = pages(written.tree)
  if (authored.length !== semantic.length) throw Error('Ast and projection disagree on pages')
  return {
    syntax,
    written,
    pages: authored.map((page, index) => {
      const written = semantic[index]
      if (!written) throw Error('Missing projected page')
      return { syntax: page, written }
    }),
  }
}

/** Test support: the same semantic projection fed straight from the scanner, for comparison. */
export function direct(source: string): Read {
  const scanned = scanLines(source)
  const elements = new Map<number, Source>()
  const enclosing: (number | undefined)[] = []
  const written: (AstRaw | undefined)[] = []
  const open: number[] = []
  for (const line of scanned.lines) {
    enclosing[line.index] = open.at(-1)
    const text = (to: number): AstRaw => ({
      type: 'raw',
      value: line.text.slice(0, to - line.from),
      position: {
        start: { line: 0, column: 0, offset: line.from },
        end: { line: 0, column: 0, offset: to },
      },
    })
    if (line.kind !== 'close') written[line.index] = text(line.to)
    else if (!line.closesAttributeLine) written[line.index] = text(line.bracket)
    if (line.kind === 'close') {
      const first = open.pop()
      const range = first === undefined ? undefined : elements.get(first)
      if (range) {
        range.to = line.to
        range.body.to = Math.max(range.body.from, line.inline ? line.bracket : line.from - 1)
      }
    } else if (line.kind === 'page') open.length = 0
    else if (line.kind === 'one' || line.kind === 'open') {
      const from = line.bracket
      const head = { from: from + 1, to: from + 1 + line.tag.end }
      if (line.kind === 'one') {
        elements.set(line.index, {
          form: 'one',
          content: line.content.to > line.content.from,
          colon: line.tag.colon,
          from,
          to: line.to,
          head,
          body: { ...line.content },
        })
      } else {
        const start =
          line.content?.from ??
          scanned.lines[(line.tagEnd?.index ?? line.index) + 1]?.from ??
          source.length
        elements.set(line.index, {
          form: 'open',
          from,
          to: from,
          head,
          body: { from: start, to: start },
        })
        open.push(line.index)
      }
    }
  }
  const pages = scannedPages(source, scanned.lines)
  const settings = new Map(
    scanYamlSources(source.length, scanned.lines).map((block) => [block.firstIndex, block]),
  )
  const projected = (line: Line): ProjectedLine => ({
    line,
    enclosing: enclosing[line.index],
    written: written[line.index],
    element: elements.get(line.index),
  })
  // The lines of the head, then of each page, each read as the Koma AST groups them: a whole
  // settings block's body at once, and notes from their opening line.
  const part = (lines: readonly Line[], page?: AstPage): ProjectPart => ({
    ...(page ? { page } : {}),
    each(visit) {
      for (let k = 0; k < lines.length; k++) {
        const line = lines[k] as Line
        const block = line.kind === 'front' ? settings.get(line.index + 1) : undefined
        if (block) {
          visit.line(projected(line))
          visit.settings({
            source: block,
            lines: lines.slice(k + 1, k + 1 + block.lastIndex - block.firstIndex + 1),
          })
          k += block.lastIndex - block.firstIndex + 1
        } else if (line.kind === 'notes' && line.block) {
          let end = k + 1
          while (lines[end]?.kind === 'notes' && !(lines[end] as { block?: unknown }).block) end++
          visit.notes({
            open: projected(line),
            from: line.block.from,
            to: line.block.to,
            body: { ...line.block.body },
            closed: line.block.closed,
            lines: end - k,
          })
          k = end - 1
        } else if (line.kind === 'memo' && line.block) {
          let end = k + 1
          while (lines[end]?.kind === 'memo' && !(lines[end] as { block?: unknown }).block) end++
          visit.memo({
            open: projected(line),
            from: line.block.from,
            to: line.block.to,
            head: { ...line.block.head },
            body: { ...line.block.body },
            closed: line.block.closed,
            lines: end - k,
          })
          k = end - 1
        } else visit.line(projected(line))
      }
    },
  })
  const starts = [...pages.keys()]
  const head = scanned.lines.slice(0, starts[0] ?? scanned.lines.length)
  return projectWritten(source, {
    openFence: scanned.openFence,
    documentSettings: [...settings.values()].find((block) => block.of === 'deck'),
    preamble: part(head),
    pages: starts.map((start, k) =>
      part(scanned.lines.slice(start, starts[k + 1]), pages.get(start)),
    ),
  })
}
export const directText = (source: string, layouts?: CustomKomaLayouts): Read =>
  resolve(direct(source), layouts)
/** Resolve a detached copy, as a repeated read must not alter a retained projection. */
export const resolveCopy = (read: { written: Read }, layouts?: CustomKomaLayouts): Read =>
  resolve(structuredClone(read.written), layouts)

/** Each page as the scanner's lines start it and place its rule, body and settings. */
function scannedPages(source: string, lines: readonly Line[]): Map<number, AstPage> {
  const at = (offset: number) => ({ line: 0, column: 0, offset })
  const range = (from: number, to: number) => ({ start: at(from), end: at(to) })
  // The last page settings closer before each page rule ends that page's settings.
  // The first one is where a time from the notes is written into the settings (LANG-029).
  const closers: (Line | undefined)[] = []
  const firstClosers: (Line | undefined)[] = []
  let closer: Line | undefined
  let first: Line | undefined
  for (const line of [...lines].reverse()) {
    if (line.kind === 'page') closer = first = undefined
    else if (line.kind === 'front' && line.of === 'page' && line.edge === 'close') {
      closer ??= line
      first = line
    }
    closers[line.index] = closer
    firstClosers[line.index] = first
  }
  const pages = new Map<number, AstPage>()
  for (const line of lines) {
    const ruled = line.kind === 'page'
    // Before the first rule, the first content or page settings start a page of their own.
    const content =
      (line.kind === 'notes' && line.block) ||
      (line.kind === 'memo' && line.block) ||
      (line.kind === 'front' && line.of === 'page' && line.edge === 'open') ||
      ['fenced', 'literal', 'one', 'open', 'close', 'text'].includes(line.kind)
    if (!ruled && (pages.size || !content)) continue
    const settings = closers[line.index + 1]
    const close = firstClosers[line.index + 1]
    const body = settings
      ? settings.to + 1
      : ruled
        ? (lines[line.index + 1]?.from ?? source.length)
        : line.from
    pages.set(line.index, {
      type: 'page',
      ...(ruled ? { boundary: range(line.from, line.to) } : {}),
      body: range(Math.min(source.length, body), source.length),
      children: close
        ? [
            {
              type: 'settings',
              scope: 'page',
              body: range(close.from, close.from),
              children: [
                {
                  type: 'sourceLine',
                  kind: 'front',
                  value: close.text,
                  position: range(close.from, close.to),
                  data: { line: close },
                },
              ],
              position: range(close.from, close.to),
            },
          ]
        : [],
      position: range(line.from, source.length),
    })
  }
  // Each page runs to where the next starts, as the Koma AST splits the source.
  const ordered = [...pages.values()]
  for (const [k, page] of ordered.entries()) {
    const next = ordered[k + 1]
    if (next) page.position.end = at(next.position.start.offset)
  }
  return pages
}
