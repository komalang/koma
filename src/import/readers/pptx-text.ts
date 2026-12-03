/**
 * DrawingML text in PowerPoint (IO-013): a text body's paragraphs as runs with their marks and
 * links, their bullet and level, and tables, turned into imported paragraphs and lists.
 */
import type { ImportedElement, ImportedRun, ImportedText } from '../ir'
import { attr, child, elements, is, type Namespace, textContent, type XmlElement } from '../xml'
import { buildList, hasText, type ListEntry, safeLink, trimText, type Warnings } from './common'

export const A: Namespace = [
  'http://schemas.openxmlformats.org/drawingml/2006/main',
  'http://purl.oclc.org/ooxml/drawingml/main',
]
export const R: Namespace = [
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
  'http://purl.oclc.org/ooxml/officeDocument/relationships',
]
const MC = 'http://schemas.openxmlformats.org/markup-compatibility/2006'

/** A part's relationships by id: where each points and whether it leaves the file. */
export type Relationships = ReadonlyMap<string, { target: string; type: string; external: boolean }>

export interface TextContext {
  readonly page: number
  readonly rels: Relationships
  readonly warnings: Warnings
}

/** Markup-compatibility choices read as their fallback, which needs no extension to understand. */
export function compatible(nodes: readonly XmlElement[]): XmlElement[] {
  return nodes.flatMap((node) => {
    if (!is(node, MC, 'AlternateContent')) return [node]
    const chosen = child(node, MC, 'Fallback') ?? child(node, MC, 'Choice')
    return compatible(elements(chosen))
  })
}

type Bullet = 'none' | 'char' | 'number' | 'inherited'

export interface Paragraph {
  readonly level: number
  readonly bullet: Bullet
  readonly text: ImportedText
}

const on = (value: string | undefined) => value === '1' || value === 'true'

/** The run's link, if it is one a page may keep; any other is said once. */
function linkOf(properties: XmlElement | undefined, context: TextContext): string | undefined {
  const id = attr(child(properties, A, 'hlinkClick'), 'id', R)
  const target = id ? context.rels.get(id) : undefined
  if (!target?.external) return undefined
  const link = safeLink(target.target)
  if (!link) context.warnings.add('link-not-web', context.page)
  return link
}

function runOf(properties: XmlElement | undefined, text: string, context: TextContext) {
  const run: { -readonly [K in keyof ImportedRun]: ImportedRun[K] } = { text }
  if (on(attr(properties, 'b'))) run.bold = true
  if (on(attr(properties, 'i'))) run.italic = true
  const strike = attr(properties, 'strike')
  if (strike && strike !== 'noStrike') run.strike = true
  const link = linkOf(properties, context)
  const underline = attr(properties, 'u')
  // A link's underline is how PowerPoint draws links; the theme draws them in Koma.
  if (link) run.link = link
  else if (underline && underline !== 'none') run.underline = true
  return run
}

function bulletOf(properties: XmlElement | undefined): Bullet {
  if (child(properties, A, 'buNone')) return 'none'
  if (child(properties, A, 'buAutoNum')) return 'number'
  if (child(properties, A, 'buChar') || child(properties, A, 'buBlip')) return 'char'
  return 'inherited'
}

/** One `a:p` as runs, with its level and bullet. */
function paragraphOf(element: XmlElement, context: TextContext): Paragraph {
  const properties = child(element, A, 'pPr')
  const level = Math.min(8, Math.max(0, Number(attr(properties, 'lvl') ?? 0) || 0))
  const bullet = bulletOf(properties)
  const text: ImportedRun[] = []
  for (const node of compatible(elements(element))) {
    if (is(node, A, 'r') || is(node, A, 'fld')) {
      const value = textContent(child(node, A, 't'))
      text.push(runOf(child(node, A, 'rPr'), value, context))
    } else if (is(node, A, 'br')) text.push({ text: '\n' })
  }
  return { level, bullet, text: trimText(text) }
}

/** The paragraphs of a text body (`p:txBody`, `a:txBody`). */
export const paragraphsOf = (body: XmlElement | undefined, context: TextContext): Paragraph[] =>
  compatible(elements(body, A, 'p')).map((element) => paragraphOf(element, context))

/**
 * Paragraphs as imported elements. In a body placeholder a paragraph is a list item unless it
 * turns its bullet off; elsewhere only one that sets a bullet is.
 */
export function blocksOf(paragraphs: readonly Paragraph[], bulleted: boolean): ImportedElement[] {
  const blocks: ImportedElement[] = []
  let pending: ListEntry[] = []
  const flush = () => {
    const list = buildList(pending)
    if (list) blocks.push(list)
    pending = []
  }
  for (const paragraph of paragraphs) {
    if (!hasText(paragraph.text)) continue
    const item = bulleted
      ? paragraph.bullet !== 'none'
      : paragraph.bullet === 'char' || paragraph.bullet === 'number'
    if (item)
      pending.push({
        level: paragraph.level,
        ordered: paragraph.bullet === 'number',
        text: paragraph.text,
      })
    else {
      flush()
      blocks.push({ kind: 'paragraph', text: paragraph.text })
    }
  }
  flush()
  return blocks
}

/** Paragraphs joined into one text, each on its own line. */
export function joined(paragraphs: readonly Paragraph[]): ImportedText {
  const text: ImportedRun[] = []
  for (const paragraph of paragraphs) {
    if (!hasText(paragraph.text)) continue
    if (text.length) text.push({ text: '\n' })
    text.push(...paragraph.text)
  }
  return text
}

/** A DrawingML table, its first row the header; merged cells keep their place, empty. */
export function tableOf(table: XmlElement, context: TextContext): ImportedElement | undefined {
  const rows = elements(table, A, 'tr').map((row) =>
    elements(row, A, 'tc').map((cell) =>
      on(attr(cell, 'hMerge')) || on(attr(cell, 'vMerge'))
        ? []
        : joined(paragraphsOf(child(cell, A, 'txBody'), context)),
    ),
  )
  const [header, ...body] = rows
  if (!header) return undefined
  return { kind: 'table', header, rows: body }
}

/** Plain text of a text body, paragraphs separated by blank lines, for presenter notes. */
export function plainText(body: XmlElement | undefined, context: TextContext): string {
  return paragraphsOf(body, context)
    .map((paragraph) => paragraph.text.map((run) => run.text).join(''))
    .filter((line) => line.trim() !== '')
    .join('\n\n')
}
