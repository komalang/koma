/**
 * Completion and hover (CLI-018): tag names after `[`, setting keys and the values of `layout`
 * and `theme` in a settings block, and what a finding, a tag or a page boundary under the
 * caret means. Everything comes from the language core and the theme the document names.
 */
import type { Position } from '../../../core/lang/ast/position'
import {
  type AstElement,
  type AstNode,
  type AstPage,
  type AstSettings,
  walkAst,
} from '../../../core/lang/ast/tree'
import { BUILTIN_KOMA_TAGS, rawKomaTag } from '../../../core/lang/semantics/koma-tags'
import { DECK_KEYS, PAGE_KEYS } from '../../../core/lang/semantics/project-common'
import { SHIPPED_THEMES } from '../../../core/model/themes/theme'
import { advised } from '../findings'
import type { Analysed, DocumentTheme, SourceFinding } from './document'
import { pageSetting } from './outline'
import type { LspPosition } from './positions'

/** Language Server completion item kinds. */
const KIND = { property: 10, value: 12, keyword: 14, class: 7 } as const

const inside = (position: Position, offset: number) =>
  position.start.offset <= offset && offset <= position.end.offset

/** Whether a node keeps the line at `lineStart` as text that is not Koma. */
function keepsVerbatim(node: AstNode, lineStart: number): boolean {
  if (node.type === 'notes' || node.type === 'memo')
    return node.position.start.offset < lineStart && lineStart <= node.position.end.offset
  if (node.type === 'element' && rawKomaTag(node.tagName) && node.opening) {
    const end = node.closing?.position.start.offset ?? node.position.end.offset
    return node.opening.end.offset < lineStart && lineStart < end
  }
  return (
    node.type === 'sourceLine' &&
    node.position.start.offset === lineStart &&
    (node.kind === 'fenced' || node.kind === 'literal' || node.kind === 'comment')
  )
}

/** Lines whose text is not Koma: notes, memos, code, math, diagrams and charts. */
const verbatim = (document: Analysed, lineStart: number) =>
  [...walkAst(document.tree())].some((node) => keepsVerbatim(node, lineStart))

/** The settings block whose lines hold `lineStart`, if any. */
function settingsAt(document: Analysed, lineStart: number) {
  for (const node of walkAst(document.tree()))
    if (
      node.type === 'settings' &&
      node.body.start.offset <= lineStart &&
      lineStart < node.body.end.offset
    )
      return node
  return undefined
}

/** Where completion is asked: the line before the caret, and the word after it. */
interface Place {
  document: Analysed
  offset: number
  lineStart: number
  before: string
  end: number
}

const item = (
  place: Place,
  from: number,
  label: string,
  kind: number,
  newText: string,
  detail?: string,
) => ({
  label,
  kind,
  ...(detail ? { detail } : {}),
  textEdit: { range: place.document.index.range(from, place.end), newText },
})

/** A name, with `: ` after it unless a colon follows already. */
const named = (place: Place, name: string) =>
  place.document.text[place.end] === ':' ? name : `${name}: `

function settingItems(place: Place, settings: AstSettings, theme: DocumentTheme) {
  const { before, lineStart, offset } = place
  if (/^[A-Za-z-]*$/.test(before)) {
    const written = new Set(
      settings.children
        .filter((line) => line.kind === 'setting' && line.position.start.offset !== lineStart)
        .map((line) => line.value.slice(0, line.value.indexOf(':')).trim()),
    )
    return [...(settings.scope === 'document' ? DECK_KEYS : PAGE_KEYS)]
      .filter((name) => !written.has(name))
      .sort()
      .map((name) => item(place, lineStart, name, KIND.property, named(place, name)))
  }
  const value = /^(layout|theme):[ \t]*([\w./-]*)$/.exec(before)
  if (!value) return []
  const from = offset - (value[2]?.length ?? 0)
  const values = value[1] === 'layout' ? Object.keys(theme?.komaLayouts ?? {}) : [...SHIPPED_THEMES]
  return values.sort().map((name) => item(place, from, name, KIND.value, name))
}

function tagItems(place: Place, theme: DocumentTheme) {
  const tag = /^[ \t]*\[([A-Za-z][\w-]*)?$/.exec(place.before)
  if (!tag || verbatim(place.document, place.lineStart)) return []
  const from = place.offset - (tag[1]?.length ?? 0)
  const builtIn = Object.entries(BUILTIN_KOMA_TAGS).map(([name, definition]) =>
    item(
      place,
      from,
      name,
      KIND.keyword,
      named(place, name),
      definition.defaultSlot ? 'slot' : 'element',
    ),
  )
  const themed = Object.entries(theme?.komaTags ?? {}).map(([name, declaration]) =>
    item(
      place,
      from,
      name,
      KIND.class,
      named(place, name),
      `theme tag, extends ${declaration.extends}`,
    ),
  )
  return [...builtIn, ...themed]
}

export function completion(document: Analysed, at: LspPosition, theme: DocumentTheme) {
  const { text, index } = document
  const offset = index.offset(at)
  const lineStart = text.lastIndexOf('\n', offset - 1) + 1
  let end = offset
  while (/[\w./-]/.test(text[end] ?? '')) end++
  const place = { document, offset, lineStart, before: text.slice(lineStart, offset), end }
  const settings = settingsAt(document, lineStart)
  return settings ? settingItems(place, settings, theme) : tagItems(place, theme)
}

/** Markdown's own marks in a text shown as it is. */
const plain = (text: string) => text.replace(/[\\`*_[\]<>#|~]/g, '\\$&')

/** What a tag's name is: built in, the theme's, or neither. */
function tagKind(name: string | null, theme: DocumentTheme): string {
  if (name === null) return 'An element without a name'
  if (Object.hasOwn(BUILTIN_KOMA_TAGS, name)) {
    const { defaultSlot, content } = BUILTIN_KOMA_TAGS[name] ?? {}
    const role = defaultSlot ? `slot, placed in the layout's \`${defaultSlot}\`` : 'element'
    return `\`${name}\`: built-in ${role}; holds ${content}`
  }
  const declared = theme && Object.hasOwn(theme.komaTags, name) ? theme.komaTags[name] : undefined
  if (declared) return `\`${name}\`: the theme's tag, extends \`${declared.extends}\``
  return `\`${name}\`: not an element Koma or the theme knows`
}

function describeTag(element: AstElement, theme: DocumentTheme): string {
  const lines = [tagKind(element.tagName, theme)]
  const tag = element.children[0]
  for (const token of tag?.type === 'elementTag' ? tag.children : []) {
    if (token.kind === 'attributeAssignment') {
      const key = token.value.slice(0, token.separator)
      const value = token.value.slice(token.separator + 1)
      lines.push(`- \`${key}\` = \`${value}\` (${token.valueKind})`)
    } else if (token.kind === 'selector' && token.value !== element.tagName)
      lines.push(`- ${token.value.startsWith('#') ? 'id' : 'class'} \`${token.value.slice(1)}\``)
  }
  return lines.join('\n')
}

/** The findings at an offset: in their range, or on their line when they have none. */
function findingsAt(findings: readonly SourceFinding[], offset: number, line: number) {
  return advised(findings)
    .filter((finding) =>
      'range' in finding && finding.range
        ? finding.range.from <= offset && offset <= finding.range.to
        : finding.line !== undefined && finding.line - 1 === line,
    )
    .map(
      (finding) =>
        `**${finding.level}** \`${finding.code}\`${finding.detail ? `: ${plain(finding.detail)}` : ''}${finding.advice ? `\n\n${plain(finding.advice)}` : ''}`,
    )
}

export function hover(
  document: Analysed,
  at: LspPosition,
  findings: readonly SourceFinding[],
  theme: DocumentTheme,
) {
  const offset = document.index.offset(at)
  const parts = findingsAt(findings, offset, document.index.position(offset).line)
  let tag: AstElement | undefined
  let page: { node: AstPage; number: number } | undefined
  const pages = [...walkAst(document.tree())].filter(
    (node): node is AstPage => node.type === 'page',
  )
  for (const node of walkAst(document.tree())) {
    const opening = node.type === 'element' ? node.children[0] : undefined
    if (
      node.type === 'element' &&
      opening?.type === 'elementTag' &&
      inside(opening.position, offset)
    )
      tag = node
  }
  pages.forEach((node, k) => {
    if (node.boundary && inside(node.boundary, offset)) page = { node, number: k + 1 }
  })
  if (tag) parts.push(describeTag(tag, theme))
  if (page) {
    const layout = pageSetting(page.node, 'layout')
    parts.push(`Page ${page.number} of ${pages.length}${layout ? `, layout \`${layout}\`` : ''}`)
  }
  if (parts.length === 0) return null
  return { contents: { kind: 'markdown', value: parts.join('\n\n---\n\n') } }
}
