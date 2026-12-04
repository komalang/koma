/**
 * The content of an HTML slide as imported elements (IO-018): headings, paragraphs, lists,
 * code, tables and pictures, with the presenter notes (`<aside class="notes">`) collected beside
 * them. Only text and the marks Koma writes are kept: no attribute, script, style or event
 * handler reaches the output, a link only to the web or mail, a picture only as a link inside the
 * document's folder.
 */
import type {
  ImportedElement,
  ImportedList,
  ImportedListItem,
  ImportedRun,
  ImportedText,
} from '../ir'
import {
  hasText,
  linkedPicture,
  notesText,
  quote,
  RunBuilder,
  safeLink,
  safePicturePath,
  trimText,
  type Warnings,
} from './common'
import { classes, type HtmlElement, type HtmlNode, textContent } from './html-tree'

type Marks = Omit<ImportedRun, 'text'>

const MARKS: Record<string, Marks> = {
  strong: { bold: true },
  b: { bold: true },
  em: { italic: true },
  i: { italic: true },
  cite: { italic: true },
  u: { underline: true },
  ins: { underline: true },
  s: { strike: true },
  del: { strike: true },
  strike: { strike: true },
  code: { code: true },
  kbd: { code: true },
  samp: { code: true },
  tt: { code: true },
}
const INLINE = new Set([
  'a',
  'br',
  'span',
  'small',
  'big',
  'mark',
  'sub',
  'sup',
  'abbr',
  'q',
  'time',
  'label',
  'font',
  'bdi',
  'bdo',
  'data',
  'var',
  'dfn',
  'wbr',
])
const MEDIA = new Set([
  'iframe',
  'object',
  'embed',
  'video',
  'audio',
  'canvas',
  'svg',
  'math',
  'form',
  'input',
  'button',
  'select',
  'textarea',
])
const CODE_ONLY = new Set(['script', 'style', 'noscript', 'template', 'link', 'meta'])

export interface HtmlReading {
  readonly warner: Warnings
  /** Presenter notes found in the content. */
  readonly notes: string[]
}

/** Runs from inline HTML; pictures inside it are set apart in `pictures`. */
function appendInline(
  node: HtmlNode,
  marks: Marks,
  out: RunBuilder,
  pictures: ImportedElement[],
  reading: HtmlReading,
): void {
  if (node.kind === 'text') {
    out.add(marks.code ? node.text : node.text.replace(/\s+/g, ' '), marks)
    return
  }
  const { name } = node
  if (name === 'br') out.add('\n', marks)
  else if (name === 'img') pictures.push(...picture(node, reading.warner))
  else if (CODE_ONLY.has(name) || MEDIA.has(name)) skipped(node, reading.warner)
  if (name === 'br' || name === 'img' || CODE_ONLY.has(name) || MEDIA.has(name)) return
  if (classes(node).includes('fragment')) fragments(reading.warner)
  let next = { ...marks, ...MARKS[name] }
  if (name === 'a') {
    const href = node.attrs.get('href')?.trim() ?? ''
    const link = safeLink(href)
    if (link) next = { ...next, link }
    else if (/^javascript:/i.test(href)) reading.warner.add('javascript-link')
    else if (href && !href.startsWith('#'))
      reading.warner.add('link-not-carried', { target: quote(href) })
  }
  for (const child of node.children) appendInline(child, next, out, pictures, reading)
}

const fragments = (warner: Warnings) => warner.add('fragments')

function skipped(node: HtmlElement, warner: Warnings): void {
  if (CODE_ONLY.has(node.name)) warner.add('scripts-and-styles')
  else warner.add('html-element', { name: node.name })
}

const MATH_ALONE = /^\s*(?:\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\])\s*$/

/** Text runs with `\(…\)` read as inline math, as Reveal's math plugin writes it. */
function withMath(text: ImportedText): ImportedText {
  return text.flatMap((run): ImportedRun[] => {
    if (run.code || run.math || !run.text.includes('\\(')) return [run]
    return run.text
      .split(/\\\(([\s\S]+?)\\\)/)
      .map((part, index) =>
        index % 2 ? { text: part.trim(), math: true } : { ...run, text: part },
      )
      .filter((part) => part.text !== '')
  })
}

/** The inline content of `nodes` as one piece of text, and the pictures it held. */
function inlineOf(nodes: readonly HtmlNode[], reading: HtmlReading) {
  const out = new RunBuilder()
  const pictures: ImportedElement[] = []
  for (const node of nodes) appendInline(node, {}, out, pictures, reading)
  return { text: withMath(trimText(out.runs)), pictures }
}

function picture(node: HtmlElement, warner: Warnings): ImportedElement[] {
  const source = node.attrs.get('src') ?? node.attrs.get('data-src') ?? ''
  const path = safePicturePath(source)
  if (!path) {
    if (/^\s*data:/i.test(source)) warner.add('picture-data')
    else warner.add('picture-outside', { path: quote(source) })
    return []
  }
  warner.add('picture-linked', { path: quote(source) })
  return [{ kind: 'koma', source: linkedPicture(path, node.attrs.get('alt') ?? '') }]
}

/** Code as it was written, with the blank lines around it and its common indent removed. */
function codeOf(pre: HtmlElement, warner: Warnings): ImportedElement {
  const code = pre.children.find(
    (child): child is HtmlElement => child.kind === 'element' && child.name === 'code',
  )
  const named = [...classes(code ?? pre), `language-${code?.attrs.get('data-lang') ?? ''}`]
    .map((name) => /^(?:language|lang)-([\w+#.-]{1,32})$/.exec(name)?.[1])
    .find(Boolean)
  if (code?.attrs.has('data-line-numbers')) warner.add('highlighted-lines')
  const lines = textContent(code ?? pre)
    .replace(/^\n/, '')
    .replace(/\s+$/, '')
    .split('\n')
  while (lines.length && !lines[0]?.trim()) lines.shift()
  const indent = Math.min(
    ...lines.filter((line) => line.trim()).map((line) => /^[ \t]*/.exec(line)?.[0].length ?? 0),
  )
  const text = lines.map((line) => line.slice(Number.isFinite(indent) ? indent : 0)).join('\n')
  return { kind: 'code', code: text, ...(named ? { language: named.toLowerCase() } : {}) }
}

const elementsIn = (node: HtmlElement) =>
  node.children.filter((child): child is HtmlElement => child.kind === 'element')

function listOf(node: HtmlElement, reading: HtmlReading): ImportedList {
  const items = elementsIn(node)
    .filter((child) => child.name === 'li')
    .map((li): ImportedListItem => {
      if (classes(li).includes('fragment')) fragments(reading.warner)
      const nested = elementsIn(li).filter((child) => child.name === 'ul' || child.name === 'ol')
      const { text, pictures } = inlineOf(
        li.children.filter((child) => !nested.includes(child as HtmlElement)),
        reading,
      )
      if (pictures.length) reading.warner.add('html-list-item-picture')
      const lists = nested.map((child) => listOf(child, reading))
      const [first] = lists
      const children = first && { ...first, items: lists.flatMap((list) => list.items) }
      return children ? { text, children } : { text }
    })
  return { kind: 'list', ordered: node.name === 'ol', items }
}

function tableOf(node: HtmlElement, reading: HtmlReading): ImportedElement[] {
  const rows: HtmlElement[] = []
  const collect = (from: HtmlElement) => {
    for (const child of elementsIn(from))
      if (child.name === 'tr') rows.push(child)
      else if (child.name === 'thead' || child.name === 'tbody' || child.name === 'tfoot')
        collect(child)
  }
  collect(node)
  const cells = rows.map((row) =>
    elementsIn(row)
      .filter((cell) => cell.name === 'td' || cell.name === 'th')
      .map((cell) => inlineOf(cell.children, reading).text),
  )
  const [header, ...rest] = cells
  return header ? [{ kind: 'table', header, rows: rest }] : []
}

/** The elements HTML content holds, its notes added to `reading.notes`. */
export function htmlElements(nodes: readonly HtmlNode[], reading: HtmlReading): ImportedElement[] {
  const elements: ImportedElement[] = []
  let pending: HtmlNode[] = []
  const flush = () => {
    const { text, pictures } = inlineOf(pending, reading)
    pending = []
    const alone = text.length === 1 && !text[0]?.code ? MATH_ALONE.exec(text[0]?.text ?? '') : null
    if (alone) elements.push({ kind: 'math', tex: (alone[1] ?? alone[2] ?? '').trim() })
    else if (hasText(text)) elements.push({ kind: 'paragraph', text })
    elements.push(...pictures)
  }
  for (const node of nodes) {
    if (node.kind === 'text' || INLINE.has(node.name) || node.name in MARKS) {
      pending.push(node)
      continue
    }
    flush()
    elements.push(...blockOf(node, reading))
  }
  flush()
  return elements
}

function blockOf(node: HtmlElement, reading: HtmlReading): ImportedElement[] {
  const { name } = node
  const { warner } = reading
  if (classes(node).includes('fragment')) fragments(warner)
  const heading = /^h([1-6])$/.exec(name)
  if (heading) {
    const { text, pictures } = inlineOf(node.children, reading)
    const level = Number(heading[1]) as 1 | 2 | 3 | 4 | 5 | 6
    return [...(hasText(text) ? [{ kind: 'heading' as const, level, text }] : []), ...pictures]
  }
  switch (name) {
    case 'p':
    case 'figcaption':
    case 'dt':
    case 'dd':
      return htmlElements(node.children, reading)
    case 'ul':
    case 'ol':
    case 'menu':
      return [listOf(node, reading)]
    case 'pre':
      return [codeOf(node, warner)]
    case 'img':
      return picture(node, warner)
    case 'table':
      return tableOf(node, reading)
    case 'hr':
      return []
    case 'blockquote':
      warner.add('quotation')
      return htmlElements(node.children, reading)
    case 'aside':
      if (!classes(node).includes('notes')) return htmlElements(node.children, reading)
      reading.notes.push(notesText(htmlElements(node.children, { ...reading, notes: [] })))
      return []
  }
  if (CODE_ONLY.has(name) || MEDIA.has(name)) {
    skipped(node, warner)
    return []
  }
  return htmlElements(node.children, reading)
}
