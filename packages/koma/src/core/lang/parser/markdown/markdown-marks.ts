/**
 * Marks and settings both readers of a box's text share: how underscores read, where a mark was
 * found, and the patterns for bare URLs, footnote marks and inline math (LANG-011).
 */

export type Underscores = 'legacy' | 'underline'
export const KOMA_UNDERSCORES: Underscores = 'underline'

export const ALNUM = /[A-Za-z0-9]/
export const URL_TAIL = /^https?:\/\/[^\s<>]*[^\s<>.,;:!?)\]'"。、）」]/

/**
 * A footnote's mark in a line, `[^label]`, whatever follows it: only a line that starts with one
 * and a `:` is a note, which the blocks have read before the line's text comes here.
 */
export const FOOTNOTE_REF = /^\[\^([^\]\s]+)\]/

/** Where inline code or math was read, for the tagger (LANG-011). */
export interface InlineSpan {
  /**
   * What a range is: inline code and math, emphasis, a link's or image's text and its address,
   * a heading line or a fenced code line, or a mark (`**`, `[`, `](`, an escape, a fence) that
   * makes one of them. Code spans its backticks and emphasis and links span their marks; the
   * marks are recorded as well, after the range they make, and what lies inside is recorded too.
   */
  kind:
    | 'code'
    | 'code-block'
    | 'math'
    | 'strong'
    | 'em'
    | 'strike'
    | 'highlight'
    | 'link'
    | 'url'
    | 'image'
    | 'heading'
    | 'mark'
    | 'footnote'
    | 'span'
    | 'name'
    | 'class'
    | 'attr-name'
    | 'attr-string'
    | 'separator'
  from: number
  to: number
  /** Structural table roles come from the canonical table reader. */
  table?: boolean
}

function isEscaped(text: string, at: number): boolean {
  let slashes = 0
  while (at - slashes > 0 && text[at - slashes - 1] === '\\') slashes++
  return slashes % 2 === 1
}

const canCloseMath = (text: string, at: number) =>
  !/\s/.test(text[at - 1] ?? '') && !/[0-9]/.test(text[at + 1] ?? '')

/** Pandoc's rule: `$` opens before a non-space and closes after one, not followed by a digit. */
export function closeMath(text: string, i: number): number {
  const after = text[i + 1]
  if (!after || /\s/.test(after) || after === '$') return -1
  let j = i + 1
  for (;;) {
    j = text.indexOf('$', j)
    if (j === -1) return -1
    if (isEscaped(text, j)) {
      j++
      continue
    }
    // An unescaped `$` is never valid inside `$...$`: abort so an unclosed `$` (or currency
    // like `$5`) never skips past a later formula's opening `$` and swallows its closing `$`.
    return canCloseMath(text, j) ? j : -1
  }
}

/** Precomputed next valid closing `$` index for each position, sharing `closeMath`'s rules. */
export function indexMathEnds(text: string): Int32Array | undefined {
  if (!text.includes('$')) return undefined
  const ends = new Int32Array(text.length)
  let next = -1
  for (let at = text.length - 1; at >= 0; at--) {
    ends[at] = next
    if (text[at] === '$' && !isEscaped(text, at)) next = canCloseMath(text, at) ? at : -1
  }
  return ends
}
