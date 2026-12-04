/**
 * The bracket lines of a koma (LANG-004 to LANG-006): a one-line element, an opening with or
 * without content after its colon, a `]` alone or at the end of a line, and the structural
 * indentation in front of them.
 */

import { builtinKomaTag, rawKomaTag } from '../semantics/koma-tags'
import { type InlineSpan, parseInline } from './markdown/markdown'
import { ATTRIBUTE_ASSIGNMENT, makesKoma, readTag, SELECTOR_PART, type Tag, TOKEN } from './tag'
import { isValueList, readValueList } from './value-kinds'

export const ONE_LINE = /^\[(.*)\]\s*$/
export const OPENER = /^\[([^\]]*)$/
export const CLOSER = /^\]\s*$/

/** A multiline opener may begin its content after an explicit colon. */
export function opening(text: string): { tag: Tag; content?: { from: number; to: number } } | null {
  if (!text.startsWith('[')) return null
  const inner = text.slice(1).replace(/\r$/, '')
  const alone = readTag(inner, false)
  if (alone) {
    const rest = alone.colon ? inner.slice(alone.contentAt) : ''
    const separator = Number(rest.startsWith(' '))
    return rest.length > separator
      ? { tag: alone, content: { from: 1 + alone.contentAt + separator, to: 1 + inner.length } }
      : { tag: alone }
  }
  const tag = readTag(inner, true)
  if (!tag?.colon || !makesKoma(tag)) return null
  const separator = Number(inner.slice(tag.contentAt).startsWith(' '))
  if (unmatchedClose(inner.slice(tag.contentAt + separator), false) !== undefined) return null
  return { tag: tag, content: { from: 1 + tag.contentAt + separator, to: 1 + inner.length } }
}
/** Column zero stays valid; otherwise only the current structural depth is indentation.
 * Other leading whitespace belongs to Markdown. Fenced code, math and notes are handled first.
 */
export function structureLine(
  raw: string,
  depth: number,
  bracket = '[',
): { text: string; indent: number } {
  const indent = depth > 0 && raw.startsWith(' '.repeat(depth * 2) + bracket) ? depth * 2 : 0
  return { text: raw.slice(indent), indent }
}
/**
 * A line whose margin has a tab, and which, with each tab as two spaces, opens an element at the
 * structural depth. The margin is spaces (LANG-019); as written it is text. A closer is read
 * whatever its margin.
 */
export function tabIndented(raw: string, depth: number): boolean {
  const margin = /^[ \t]*/.exec(raw)?.[0] ?? ''
  if (depth === 0 || !margin.includes('\t')) return false
  if (margin.replaceAll('\t', '  ').length !== depth * 2) return false
  const rest = raw.slice(margin.length)
  const one = ONE_LINE.exec(rest)
  const tag = one ? oneLineTag(one[1] ?? '') : null
  return (tag ? makesKoma(tag) : false) || opening(rest) !== null
}

export function balanced(s: string): boolean {
  const spans: InlineSpan[] = []
  if (s.includes(']{')) parseInline(s, spans)
  const attributes = spans.filter((span) => span.kind === 'attr-string')
  let depth = 0
  for (let k = 0; k < s.length; k++) {
    const attribute = attributes.find((span) => span.from === k)
    if (attribute) k = attribute.to - 1
    else if (s[k] === '\\') k++
    else if (s[k] === '[') depth++
    else if (s[k] === ']' && --depth < 0) return false
  }
  return depth === 0
}

/**
 * A one-line element that wrote content without its colon (LANG-005): a known tag name, then a
 * word that is not a tag part. The line stays text; the finding offers the colon as the fix.
 */
export function missingColon(inner: string): { at: number; content: number } | undefined {
  const name =
    /^([\p{L}_][\p{L}\p{N}\p{M}_-]*)((?:#[\p{L}\p{N}_-]+)?(?:\.[\p{L}\p{N}_-]+)*)(?=\s)/u.exec(
      inner,
    )
  if (!name?.[1] || !builtinKomaTag(name[1])) return undefined
  if (inner.includes(':') && readTag(inner, true)) return undefined
  const words = [...inner.matchAll(TOKEN)]
  for (let k = 1; k < words.length; k++) {
    const word = words[k]?.[0] ?? ''
    if (!SELECTOR_PART.test(word) && !ATTRIBUTE_ASSIGNMENT.test(word)) {
      const previous = words[k - 1]
      return previous
        ? { at: (previous.index ?? 0) + previous[0].length, content: words[k]?.index ?? 0 }
        : undefined
    }
  }
  return undefined
}

/** Brackets in a valid quoted attribute are data, not structural delimiters. */
export function oneLineTag(inner: string): Tag | null {
  const tag = readTag(inner, true)
  if (!tag) return null
  if (tag.colon && rawKomaTag(tag.name)) return tag
  let structural = inner
  for (let i = tag.tokens.length - 1; i > 0; i--) {
    const token = tag.tokens[i]
    if (!token) continue
    if (!token.t.includes('[') && !token.t.includes(']')) continue
    const equals = token.t.indexOf('=')
    const value = token.t.slice(equals + 1)
    if (equals >= 0 && isValueList(value) && 'items' in readValueList(value)) {
      // A list's strings may hold brackets (LANG-037).
      const from = token.at + equals + 1
      structural = structural.slice(0, from) + structural.slice(token.at + token.t.length)
      continue
    }
    if (equals < 0 || !value.startsWith('"')) continue
    try {
      if (typeof JSON.parse(value) !== 'string') continue
    } catch {
      continue
    }
    const from = token.at + equals + 1
    structural = structural.slice(0, from) + structural.slice(token.at + token.t.length)
  }
  const first = tag.tokens[0]
  if (first?.t.startsWith('"'))
    structural = structural.slice(0, first.at) + structural.slice(first.at + first.t.length)
  return balanced(structural) ? tag : null
}

/** The final unmatched, unescaped ] on a prose line, outside inline code and math. */
export function unmatchedClose(raw: string, atEnd: boolean): number | undefined {
  const end = raw.replace(/[ \t]*\r?$/, '').length - 1
  if (end < 0 || (atEnd && raw[end] !== ']')) return undefined
  const spans: InlineSpan[] = []
  parseInline(raw.slice(0, end + 1), spans)
  const literal = spans.filter(
    (span) =>
      span.kind === 'code' ||
      span.kind === 'math' ||
      span.kind === 'url' ||
      span.kind === 'attr-string',
  )
  let brackets = 0
  for (let i = 0; i <= end; i++) {
    const skip = literal.find((span) => i >= span.from && i < span.to)
    if (skip) {
      i = skip.to - 1
      continue
    }
    if (raw[i] === '\\') {
      if (raw[i + 1] === '[') brackets++
      i++
    } else if (raw[i] === '[') brackets++
    else if (raw[i] === ']') {
      if (brackets) brackets--
      else if (!atEnd || i === end) return i
    }
  }
  return undefined
}
export const inlineClose = (raw: string) => unmatchedClose(raw, true)
