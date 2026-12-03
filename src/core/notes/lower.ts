/**
 * Markdown's syntax tree lowered into the core tree's text vocabulary (LANG-013, ADR-0014 step 4),
 * so drawing, presenting and editing can read nodes that do not depend on the parser.
 *
 * Lowering mirrors drawing branch for branch: text is sliced where drawing slices it (soft line
 * breaks stay as "\n"), marks are dropped, and what drawing shows as written stays text. What
 * depends on where the deck is drawn (an image's folder, which footnotes exist, which URLs are
 * safe) is left to drawing. Every node carries its range in the slide (`at`).
 */
import type { SyntaxNode } from '@lezer/common'
import { printValue } from '../lang/core'
import { type Attr, type Child, type Node, parseValue, str, type Value, word } from '../lang/tree'

/** Syntax that is only marks around what it holds. */
const MARKS = new Set([
  'EmphasisMark',
  'CodeMark',
  'LinkMark',
  'StrikethroughMark',
  'HeaderMark',
  'QuoteMark',
  'ListMark',
  'TaskMarker',
  'MathMark',
  'TableDelimiter',
])

const RAW_HTML = new Set(['HTMLTag', 'Comment', 'ProcessingInstruction'])

const INLINE: Record<string, string> = {
  Emphasis: 'em',
  StrongEmphasis: 'strong',
  Strikethrough: 's',
}

/** A value as written: a number, a length or a word only when it prints back the same. */
function asValue(raw: string): Value {
  const read = parseValue(raw)
  const atom = read.type !== 'word' || /^[^\s[\]";]+$/.test(raw)
  return atom && printValue(read) === raw ? read : str(raw)
}

/** A node read from `from` to `to` of the slide. */
export const made = (
  head: string,
  attrs: Attr[],
  children: Child[],
  from: number,
  to: number,
): Node => ({ head, attrs, children, at: { from, to } })

/** Adds what was read to `out`, joining text to the text before it. */
function add(out: Child[], read: Child | readonly Child[]): void {
  for (const c of Array.isArray(read) ? read : [read]) {
    if (c === '') continue
    const last = out[out.length - 1]
    if (typeof c === 'string' && typeof last === 'string') out[out.length - 1] = last + c
    else out.push(c)
  }
}

/** The inline content of `parent` between `from` and `to`, with the text around its children. */
export function lowerInline(
  parent: SyntaxNode,
  text: string,
  from = parent.from,
  to = parent.to,
): Child[] {
  const out: Child[] = []
  let at = from
  for (let child = parent.firstChild; child; child = child.nextSibling) {
    if (child.to <= from || child.from >= to || child.from < at) continue
    add(out, text.slice(at, child.from))
    at = child.to
    // Braces right after an image are its attributes (FMT-024).
    const braces = child.name === 'Image' ? IMAGE_ATTRIBUTES.exec(text.slice(at, to)) : null
    const read = braces ? imageAttributes(braces[1] ?? '') : undefined
    if (braces && read) {
      at += braces[0].length
      add(out, image(child, text, read, at))
    } else add(out, lowerNode(child, text))
  }
  add(out, text.slice(at, to))
  return out
}

/** The text of `node`'s child `name`, or undefined. */
function childText(node: SyntaxNode, name: string, text: string): string | undefined {
  const child = node.getChild(name)
  return child ? text.slice(child.from, child.to) : undefined
}

/** A link's or an image's label: what lies between its first two link marks. */
function label(node: SyntaxNode): { from: number; to: number } | undefined {
  const [open, close] = node.getChildren('LinkMark')
  return open && close ? { from: open.to, to: close.from } : undefined
}

function link(node: SyntaxNode, text: string): Child[] {
  const inside = label(node)
  const children = inside ? lowerInline(node, text, inside.from, inside.to) : []
  const href = childText(node, 'URL', text)
  // With no address, as `[1]` is, the brackets are text, as CommonMark reads a reference with no definition.
  if (href === undefined) {
    const close = node.getChildren('LinkMark')[1]
    return ['[', ...children, close ? text.slice(close.from, node.to) : '']
  }
  const attrs: Attr[] = [['href', str(href)]]
  const title = node.getChild('LinkTitle')
  if (title) attrs.push(['title', str(text.slice(title.from + 1, title.to - 1))])
  return [made('link', attrs, children, node.from, node.to)]
}

/** Braces right after an image, which may hold its attributes (FMT-024). */
const IMAGE_ATTRIBUTES = /^\{([^{}\n]*)\}/

/** A size: whole logical pixels, or a share of the room in percent. */
const SIZE = /^\d+(?:\.\d+)?%?$/

/**
 * An image's attributes from what its braces hold: `width` and `height` as sizes, `.class` and
 * `#id`; undefined when they hold anything else, so the braces stay text.
 */
function imageAttributes(inside: string): Attr[] | undefined {
  const parts = inside.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return undefined
  const sizes: Attr[] = []
  const classes: string[] = []
  let id: string | undefined
  for (const part of parts) {
    const pair = /^(width|height)=(.+)$/.exec(part)
    if (pair?.[1] && pair[2] && SIZE.test(pair[2])) sizes.push([pair[1], asValue(pair[2])])
    else if (/^\.[A-Za-z][\w-]*$/.test(part)) classes.push(part.slice(1))
    else if (/^#[A-Za-z][\w-]*$/.test(part)) id = part.slice(1)
    else return undefined
  }
  if (classes.length > 0) sizes.push(['class', str(classes.join(' '))])
  if (id) sizes.push(['id', str(id)])
  return sizes
}

/**
 * An image: its address, its alternative text as written, and its attributes. When the text has
 * marks, it is also kept read, as Pandoc keeps an image's description.
 */
function image(node: SyntaxNode, text: string, written: Attr[] = [], to = node.to): Node {
  const inside = label(node)
  const alt = inside ? text.slice(inside.from, inside.to) : ''
  const src = childText(node, 'URL', text)
  const attrs: Attr[] = src === undefined ? [] : [['src', str(src)]]
  if (alt) attrs.push(['alt', str(alt)])
  const read = inside ? lowerInline(node, text, inside.from, inside.to) : []
  const plain = read.length === 0 || (read.length === 1 && read[0] === alt)
  return made('img', [...attrs, ...written], plain ? [] : read, node.from, to)
}

function inlineCode(node: SyntaxNode, text: string): Node {
  const marks = node.getChildren('CodeMark')
  const open = marks[0]
  const close = marks[marks.length - 1]
  let code = open && close && close !== open ? text.slice(open.to, close.from) : ''
  // CommonMark strips one space from each side when both are there.
  if (code.length > 2 && code.startsWith(' ') && code.endsWith(' ') && code.trim() !== '') {
    code = code.slice(1, -1)
  }
  return made('code', [], code ? [code] : [], node.from, node.to)
}

function lowerNode(node: SyntaxNode, text: string): Child | Child[] {
  if (MARKS.has(node.name)) return []
  const source = text.slice(node.from, node.to)
  const mark = INLINE[node.name]
  if (mark) return made(mark, [], lowerInline(node, text), node.from, node.to)
  if (RAW_HTML.has(node.name))
    return made('raw', [['format', word('html')]], [source], node.from, node.to)
  switch (node.name) {
    case 'FootnoteReference': {
      const name = childText(node, 'FootnoteLabel', text) ?? ''
      return made('fnref', [['label', str(name)]], [], node.from, node.to)
    }
    case 'NoteDirection': {
      const label = node.getChild('NoteDirectionLabel')
      return made('note-direction', [], label ? lowerInline(label, text) : [], node.from, node.to)
    }
    case 'InlineCode':
      return inlineCode(node, text)
    case 'Link':
      return link(node, text)
    case 'Image':
      return image(node, text)
    case 'Autolink':
    case 'URL': {
      const url = node.name === 'URL' ? source : (childText(node, 'URL', text) ?? source)
      return made('link', [['href', str(url)]], [url], node.from, node.to)
    }
    case 'Escape':
      return source.slice(1)
    case 'HardBreak':
      return made('br', [], [], node.from, node.to)
    case 'Entity':
      return made('raw', [['format', word('entity')]], [source], node.from, node.to)
    case 'InlineMath': {
      const tex = node.getChild('MathText')
      const body = tex ? { from: tex.from, to: tex.to } : { from: node.to, to: node.to }
      const math = made('math', [], tex ? [text.slice(tex.from, tex.to)] : [], node.from, node.to)
      math.at = { from: node.from, to: node.to, body }
      return math
    }
    default:
      return lowerInline(node, text)
  }
}
