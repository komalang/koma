/**
 * The document outline (CLI-018): the settings, each page with its title and layout, the elements
 * on it as their tags name them, and the headings in its text, from the Koma AST.
 */
import type { Position } from '../../../core/lang/ast/position'
import {
  type AstChild,
  type AstElement,
  type AstPage,
  type AstSettings,
  walkAst,
} from '../../../core/lang/ast/tree'
import { BUILTIN_KOMA_TAGS } from '../../../core/lang/semantics/koma-tags'
import type { Analysed } from './document'
import type { LspRange } from './positions'

interface DocumentSymbol {
  name: string
  detail?: string
  kind: number
  range: LspRange
  selectionRange: LspRange
  children?: DocumentSymbol[]
}

/** Language Server symbol kinds. */
const KIND = { module: 2, namespace: 3, property: 7, field: 8, string: 15, object: 19 } as const

const HEADING = /^[ \t]*#{1,6}[ \t]+(\S.*?)[ \t]*$/

/** At most `limit` characters of a line, never cutting a character in two. */
const shortened = (line: string, limit = 60) => {
  const characters = Array.from(line.trim())
  return characters.length > limit
    ? `${characters.slice(0, limit - 1).join('')}…`
    : characters.join('')
}

/** The first line of text an element holds. */
function textOf(element: AstElement): string | undefined {
  for (const child of walkAst(element)) {
    if (child === element) continue
    if (
      (child.type === 'raw' || (child.type === 'sourceLine' && child.kind === 'text')) &&
      child.value.trim()
    )
      return shortened(child.value)
  }
  return undefined
}

/** How an element's tag names it: its name and selectors, as written. */
function tagWords(element: AstElement): string {
  const tag = element.children[0]
  const words =
    tag?.type === 'elementTag'
      ? tag.children.filter((token) => token.kind === 'selector').map((token) => token.value)
      : []
  return words.join(' ') || '[ ]'
}

/** The value a page's own settings give a key. */
export function pageSetting(page: AstPage, key: string): string | undefined {
  for (const child of page.children)
    if (child.type === 'settings')
      for (const line of child.children)
        if (line.kind === 'setting' && line.value.slice(0, line.value.indexOf(':')).trim() === key)
          return line.value.slice(line.settingValueAt ?? line.value.indexOf(':') + 1).trim()
  return undefined
}

type Symbols = (node: AstChild) => DocumentSymbol[]

/** A symbol over one node, its selection the part of it that names it. */
const symbol = (
  document: Analysed,
  node: { position: Position },
  fields: Omit<DocumentSymbol, 'range' | 'selectionRange'>,
  selection: Position = node.position,
): DocumentSymbol => ({
  ...fields,
  range: document.index.range(node.position.start.offset, node.position.end.offset),
  selectionRange: document.index.range(selection.start.offset, selection.end.offset),
})

function settingsSymbol(document: Analysed, node: AstSettings): DocumentSymbol {
  const children = node.children.flatMap((line): DocumentSymbol[] => {
    const colon = line.value.indexOf(':')
    if (line.kind !== 'setting' || colon < 1) return []
    const value = line.value.slice(line.settingValueAt ?? colon + 1).trim()
    const name = line.value.slice(0, colon).trim()
    return [
      symbol(document, line, {
        name,
        ...(value ? { detail: shortened(value) } : {}),
        kind: KIND.property,
      }),
    ]
  })
  const name = node.scope === 'document' ? 'Document settings' : 'Page settings'
  return symbol(document, node, { name, kind: KIND.module, children })
}

function pageSymbol(document: Analysed, node: AstPage, number: number, visit: Symbols) {
  const title = [...walkAst(node)].find(
    (child): child is AstElement => child.type === 'element' && child.tagName === 'title',
  )
  const heading = title && textOf(title)
  const layout = pageSetting(node, 'layout')
  const { start } = node.position
  return symbol(
    document,
    node,
    {
      name: `Page ${number}${heading ? `: ${heading}` : ''}`,
      ...(layout ? { detail: layout } : {}),
      kind: KIND.namespace,
      children: node.children.flatMap(visit),
    },
    node.boundary ?? { start, end: start },
  )
}

function elementSymbol(document: Analysed, node: AstElement, visit: Symbols) {
  const tag = node.children[0]
  const text = textOf(node)
  const builtIn = node.tagName !== null && Object.hasOwn(BUILTIN_KOMA_TAGS, node.tagName)
  const slot = builtIn && BUILTIN_KOMA_TAGS[node.tagName ?? '']?.defaultSlot !== undefined
  return symbol(
    document,
    node,
    {
      name: tagWords(node),
      ...(text ? { detail: text } : {}),
      kind: slot ? KIND.field : KIND.object,
      children: node.children.flatMap(visit),
    },
    tag?.type === 'elementTag' ? tag.position : node.position,
  )
}

export function documentSymbols(document: Analysed): DocumentSymbol[] {
  let pages = 0
  const visit: Symbols = (node) => {
    if (node.type === 'settings') return [settingsSymbol(document, node)]
    if (node.type === 'page') return [pageSymbol(document, node, ++pages, visit)]
    if (node.type === 'element') return [elementSymbol(document, node, visit)]
    const heading =
      node.type === 'sourceLine' && node.kind === 'text' ? HEADING.exec(node.value)?.[1] : undefined
    return heading ? [symbol(document, node, { name: shortened(heading), kind: KIND.string })] : []
  }
  return document.tree().children.flatMap(visit)
}
