/**
 * Memos between `:::` marks on a page (LANG-048): where a block ends, its opening attributes,
 * and keeping words written into it from ending it.
 */

import type { At, Line, MemoBlock } from './line-kinds'
import { PAGE_RULE } from './scoped-fences'
import { ATTRIBUTE_ASSIGNMENT, TOKEN } from './tag'

/** A line of colons alone closes a memo; the count has no meaning, as with `+++` (LANG-019). */
const MEMO_CLOSE = /^:{3,}[ \t]*\r?$/
/** A memo's text keeps a written `\` before a line that would close it or break the page. */
const ESCAPED = /^\\(?=\\*(?::{3,}[ \t]*$|\+{3,}(?:[ \t]|$)))/

/**
 * The attribute tokens of a `:::` line that opens a memo: one or more `key=value` and nothing
 * else (LANG-048). A bare `:::` and `::: name` keep their own diagnostics (LANG-002).
 */
export function memoOpener(raw: string): { t: string; at: number }[] | undefined {
  const marks = /^:{3,}/.exec(raw)?.[0].length
  if (!marks) return undefined
  const rest = raw.slice(marks).replace(/\r$/, '')
  if (!/^[ \t]+\S/.test(rest)) return undefined
  const tokens: { t: string; at: number }[] = []
  for (const match of rest.matchAll(TOKEN)) {
    if (!ATTRIBUTE_ASSIGNMENT.test(match[0])) return undefined
    tokens.push({ t: match[0], at: marks + match.index })
  }
  return tokens.length ? tokens : undefined
}

/** The memo opened at line `i`, pushed as what it is; returns its last line. */
export function memoLines(
  texts: readonly string[],
  at: readonly At[],
  src: string,
  i: number,
  lines: Line[],
): number {
  const line = at[i] as At
  let end = i + 1
  let closed = false
  for (; end < texts.length; end++) {
    const t = texts[end] ?? ''
    // A page break always wins: an unclosed memo never takes the next page (LANG-003).
    if (PAGE_RULE.test(t)) break
    if (MEMO_CLOSE.test(t)) {
      closed = true
      break
    }
  }
  const bodyFrom = Math.min(line.to + 1, src.length)
  const boundary = at[end]?.from ?? src.length
  let bodyTo = boundary
  if (bodyTo > bodyFrom && src[bodyTo - 1] === '\n') bodyTo--
  if (bodyTo > bodyFrom && src[bodyTo - 1] === '\r') bodyTo--
  const last = closed ? end : end - 1
  const block: MemoBlock = {
    from: line.from,
    to: closed
      ? (at[end]?.to ?? src.length) - ((texts[end] ?? '').endsWith('\r') ? 1 : 0)
      : boundary,
    head: { from: line.from, to: line.to - (line.text.endsWith('\r') ? 1 : 0) },
    body: { from: bodyFrom, to: Math.max(bodyFrom, bodyTo) },
    closed,
  }
  for (let k = i; k <= last; k++)
    lines.push({
      ...(at[k] as At),
      kind: 'memo',
      edge: k === i ? 'open' : closed && k === end ? 'close' : 'body',
      ...(k === i ? { block } : {}),
    })
  return last
}

/** A memo's text as written in its body: a `\` that keeps a line from ending it is not part of it. */
export function memoText(body: string): string {
  return body
    .split('\n')
    .map((line) => line.replace(/\r$/, '').replace(ESCAPED, ''))
    .join('\n')
}

/** The body a memo's text is written as: a line that would end it, or the page, gets a `\`. */
export function memoBody(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => (/^\\*(?::{3,}[ \t]*$|\+{3,}(?:[ \t]|$))/.test(line) ? `\\${line}` : line))
    .join('\n')
}
