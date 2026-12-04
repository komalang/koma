/**
 * The CommonMark blocks of a page's notes lowered into the core tree (LANG-013), holding what
 * drawing (`render/text.ts`) draws (PRS-002). Notes are Markdown alone: no pages, boxes or slots.
 */
import type { SyntaxNode } from '@lezer/common'
import { cellContent, rowPipes } from '../lang/semantics/tables/table-row'
import { type Attr, type Child, type Node, str, word } from '../lang/tree'
import { lowerInline, made } from './lower'

const HEADING = /^(?:ATX|Setext)Heading([1-6])$/

const number = (n: number) => ({ type: 'number', n }) as const

/** The blocks under `node`, but for its own syntax. */
const nested = (node: SyntaxNode, text: string, skip: ReadonlySet<string>): Node[] =>
  children(node).flatMap((c) => (skip.has(c.name) ? [] : [lowerBlock(c, text)]))

function children(node: SyntaxNode): SyntaxNode[] {
  const out: SyntaxNode[] = []
  for (let child = node.firstChild; child; child = child.nextSibling) out.push(child)
  return out
}

/** Inline content without blanks at its ends, as headings and table cells are drawn. */
function trimmed(cs: Child[]): Child[] {
  const out = [...cs]
  const first = out[0]
  if (typeof first === 'string') out[0] = first.trimStart()
  const last = out[out.length - 1]
  if (typeof last === 'string') out[out.length - 1] = last.trimEnd()
  return out.filter((c) => c !== '')
}

/**
 * Where a heading's words are, as an editor opens on them (LYT-005): after `#` and one blank and
 * before any closing `#`, or the line above a `===` or `---` underline; without blanks after.
 */
function headingBody(node: SyntaxNode, text: string): { from: number; to: number } {
  const marks = node.getChildren('HeaderMark')
  const first = marks[0]
  if (!first) return { from: node.from, to: node.from }
  if (node.name.startsWith('SetextHeading')) {
    const line = text.slice(node.from, first.from).replace(/\s+$/, '')
    return { from: node.from, to: node.from + line.length }
  }
  const from = Math.min(first.to + (/[ \t]/.test(text.charAt(first.to)) ? 1 : 0), node.to)
  const closing = marks.length > 1 ? marks[marks.length - 1] : undefined
  const end = closing && closing.from >= from ? closing.from : node.to
  return { from, to: from + text.slice(from, end).replace(/\s+$/, '').length }
}

function listItem(item: SyntaxNode, text: string): Node {
  const task = item.getChild('Task')
  if (!task) return made('li', [], nested(item, text, new Set(['ListMark'])), item.from, item.to)
  // A task's words are drawn after its box; what follows them in the item is not drawn.
  const marker = task.getChild('TaskMarker')
  const checked = marker && /x/i.test(text.slice(marker.from, marker.to))
  const from = marker ? marker.to : task.from
  const words = made('p', [], lowerInline(task, text, from, task.to), from, task.to)
  const rest = nested(item, text, new Set(['ListMark', 'Task']))
  return made(
    'li',
    [['checked', word(checked ? 'true' : 'false')]],
    [words, ...rest],
    item.from,
    item.to,
  )
}

function list(node: SyntaxNode, text: string, head: 'ul' | 'ol'): Node {
  const attrs: Attr[] = []
  if (head === 'ol') {
    const mark = node.firstChild?.getChild('ListMark')
    const first = mark ? Number.parseInt(text.slice(mark.from, mark.to), 10) : 1
    if (first !== 1) attrs.push(['start', number(first)])
  }
  const items = node.getChildren('ListItem').map((item) => listItem(item, text))
  return made(head, attrs, items, node.from, node.to)
}

/** Each column's alignment, from the delimiter row such as `| :-- | :-: | --: |` (TBL-001). */
function alignments(line: string): (string | undefined)[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => {
      const mark = cell.trim()
      const left = mark.startsWith(':')
      const right = mark.endsWith(':')
      return left && right ? 'center' : right ? 'right' : left ? 'left' : undefined
    })
}

/**
 * A row with a cell for every column. An empty cell has no node of its own, so each cell's column
 * is counted from the unescaped pipes before it, and the columns between are filled empty.
 */
function tableRow(
  row: SyntaxNode,
  text: string,
  head: boolean,
  align: readonly (string | undefined)[],
): Node {
  const written = text.slice(row.from, row.to)
  const leading = written.trimStart().startsWith('|') ? 1 : 0
  const cells = new Map<number, SyntaxNode>()
  for (const cell of row.getChildren('TableCell')) {
    const pipes = rowPipes(written.slice(0, cell.from - row.from)).length
    cells.set(pipes - leading, cell)
  }
  const count = Math.max(align.length, ...[...cells.keys()].map((column) => column + 1))
  const out: Node[] = []
  for (let column = 0; column < count; column++) {
    const cell = cells.get(column)
    const side = align[column]
    const attrs: Attr[] = side ? [['align', word(side)]] : []
    const tag = head ? 'th' : 'td'
    if (!cell) out.push({ head: tag, attrs, children: [] })
    else
      out.push(made(tag, attrs, cellContent(trimmed(lowerInline(cell, text))), cell.from, cell.to))
  }
  return made('tr', head ? [['head', word('true')]] : [], out, row.from, row.to)
}

function table(node: SyntaxNode, text: string): Node {
  const header = node.getChild('TableHeader')
  const delimiter = node.getChild('TableDelimiter')
  const align = delimiter ? alignments(text.slice(delimiter.from, delimiter.to)) : []
  const rows = node.getChildren('TableRow').map((row) => tableRow(row, text, false, align))
  const head = header ? [tableRow(header, text, true, align)] : []
  return made('table', [], [...head, ...rows], node.from, node.to)
}

const raw = (format: string, node: SyntaxNode, text: string): Node =>
  made('raw', [['format', word(format)]], [text.slice(node.from, node.to)], node.from, node.to)

/** One block and what it holds. */
export function lowerBlock(n: SyntaxNode, text: string): Node {
  const level = HEADING.exec(n.name)?.[1]
  if (level) {
    const h = made(
      'h',
      [['level', number(Number(level))]],
      trimmed(lowerInline(n, text)),
      n.from,
      n.to,
    )
    h.at = { from: n.from, to: n.to, body: headingBody(n, text) }
    return h
  }
  switch (n.name) {
    case 'Paragraph':
      return made('p', [], lowerInline(n, text), n.from, n.to)
    case 'FootnoteDefinition': {
      // Its label, then its text after the `]:` and one blank (LYT-012).
      const label = n.getChild('FootnoteLabel')
      const close = n.getChildren('FootnoteMark')[1]
      const from = close ? close.to + (/[ \t]/.test(text.charAt(close.to)) ? 1 : 0) : n.from
      const name = label ? text.slice(label.from, label.to) : ''
      return made('fn', [['label', str(name)]], lowerInline(n, text, from, n.to), n.from, n.to)
    }
    case 'BulletList':
      return list(n, text, 'ul')
    case 'OrderedList':
      return list(n, text, 'ol')
    case 'Blockquote':
      return made('quote', [], nested(n, text, new Set(['QuoteMark'])), n.from, n.to)
    case 'FencedCode': {
      const info = n.getChild('CodeInfo')
      const code = n.getChild('CodeText')
      const words = info ? text.slice(info.from, info.to).trim() : ''
      const lang = words.split(/\s+/)[0] ?? ''
      const meta = words.slice(lang.length).trim()
      const attrs: Attr[] = []
      if (lang) attrs.push(['lang', str(lang)])
      if (meta) attrs.push(['meta', str(meta)])
      const body = code ? text.slice(code.from, code.to) : ''
      return made('pre', attrs, body ? [body] : [], n.from, n.to)
    }
    case 'CodeBlock': {
      // Its lines without their indent.
      const lineStart = text.lastIndexOf('\n', n.from - 1) + 1
      const body = text
        .slice(lineStart, n.to)
        .split('\n')
        .map((line) => line.replace(/^(?: {1,4}|\t)/, ''))
        .join('\n')
      // Marked, as only a fence's code is a fence (DGM-001, CODE-001).
      return made('pre', [['indented', word('true')]], body ? [body] : [], n.from, n.to)
    }
    case 'HorizontalRule':
      return made('hr', [], [], n.from, n.to)
    case 'Table':
      return table(n, text)
    case 'MathBlock': {
      const tex = n.getChild('MathText')
      const eq = made('eq', [], tex ? [text.slice(tex.from, tex.to)] : [], n.from, n.to)
      eq.at = {
        from: n.from,
        to: n.to,
        body: tex ? { from: tex.from, to: tex.to } : { from: n.to, to: n.to },
      }
      return eq
    }
    case 'HTMLBlock':
      return raw('html', n, text)
    case 'LinkReference':
      return raw('reference', n, text)
    case 'CommentBlock':
    case 'ProcessingInstructionBlock':
      return raw('comment', n, text)
    default:
      // Anything else is shown as written.
      return raw('markdown', n, text)
  }
}
