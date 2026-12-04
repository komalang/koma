/**
 * How far a koma opened on a line reaches (LANG-004, LANG-005): its whole head, across attribute
 * continuation lines, whether a `]` closes it before the next page, and where a raw element ends.
 */

import { payloadMargin } from '../../ast/payload'
import { startsComment } from '../../format/comment-mark'
import {
  CLOSER,
  inlineClose,
  missingColon,
  ONE_LINE,
  oneLineTag,
  opening,
  structureLine,
  unmatchedClose,
} from '../../parser/bracket-lines'
import type { At } from '../../parser/line-kinds'
import { fenceCloses, fenceOpen } from '../../parser/markdown/markdown'
import { PAGE_RULE, PAGE_SETTINGS_RULE } from '../../parser/scoped-fences'
import { makesKoma, readContinuedTag } from '../../parser/tag'
import { rawKomaTag } from '../koma-tags'

/** `+++` alone or with a label (LANG-003) starts a page. */
export const PAGE = PAGE_RULE
/** A comment: `;` at the start of a line, after its structural indentation (LANG-003). */
export const isComment = (raw: string, depth: number) =>
  startsComment(raw, payloadMargin(raw, depth))

/** The readers of komas in one text, its lines and their positions already split. */
export function komaReach(texts: readonly string[], src: string, at: readonly At[]) {
  const rawEnd = (start: number, outerDepth: number): number => {
    const indent = ' '.repeat(outerDepth * 2)
    for (let n = start + 1; n < texts.length; n++) {
      const line = (texts[n] ?? '').replace(/\r$/, '')
      if (line.startsWith(indent) && /^\][ \t]*$/.test(line.slice(indent.length))) return n
      // A document-level page boundary wins over an unterminated raw element.
      // Authored raw payload is indented inside the element.
      if (PAGE.test(line)) return -1
      if (line.trim() && !line.startsWith(`${indent}  `)) return -1
    }
    return -1
  }
  const openingAt = (index: number, depth: number) => {
    const line = at[index]
    if (!line) return undefined
    const bom = index === 0 && line.text.startsWith('\ufeff') ? 1 : 0
    const { text, indent } = structureLine(line.text.slice(bom), depth)
    const initial = opening(text)
    if (!initial) return undefined
    const bracket = line.from + bom + indent
    const continued = initial.tag.colon
      ? undefined
      : readContinuedTag(text.slice(1), texts, index, indent)
    if (!continued)
      return {
        tag: initial.tag,
        content: initial.content && {
          from: bracket + initial.content.from,
          to: bracket + initial.content.to,
        },
        last: index,
        inlineEnd: undefined,
      }
    const { tag, lastLine: last, end } = continued
    const from = bracket + 1 + tag.contentAt
    const start = from + Number(src[from] === ' ')
    const to = bracket + 1 + end
    const payload = src.slice(start, to)
    const close = tag.colon ? unmatchedClose(payload, false) : undefined
    if (close !== undefined && close !== payload.trimEnd().length - 1) return undefined
    const inlineEnd = close === undefined ? undefined : start + close
    const bodyEnd = inlineEnd ?? to
    return {
      tag,
      content:
        tag.colon && (start < bodyEnd || inlineEnd !== undefined)
          ? { from: start, to: bodyEnd }
          : undefined,
      last,
      inlineEnd,
    }
  }
  /** Is there a `]` line closing the box opened at line k, before the next page? */
  const closes = (k: number, outerDepth: number) => {
    let depth = outerDepth + 1
    const first = openingAt(k, outerDepth)
    const firstText = first?.content ? src.slice(first.content.from, first.content.to) : ''
    let fence: string | null =
      fenceOpen(firstText)?.mark ?? (firstText.trim() === '$$' ? '$$' : null)
    for (let j = (first?.last ?? k) + 1; j < texts.length; j++) {
      const raw = texts[j] ?? ''
      const payload = raw.slice(payloadMargin(raw, depth))
      if (PAGE.test(raw)) return false
      if (fence) {
        if (fence === '$$' ? raw.trim() === '$$' : fenceCloses(payload, fence)) fence = null
        continue
      }
      const code = fenceOpen(payload)
      if (code || raw.trim() === '$$') {
        fence = code?.mark ?? '$$'
        continue
      }
      // A page boundary owns this line even when an element has not closed.
      if (PAGE.test(raw)) return false
      // A `---` after content is one line said and not drawn, and a comment is not text: neither
      // closes this element.
      if (PAGE_SETTINGS_RULE.test(raw) || isComment(raw, depth)) continue
      const written = structureLine(raw, depth).text
      const one = ONE_LINE.exec(written)
      const oneTag = one ? oneLineTag(one[1] ?? '') : null
      // Read each line as the scan below reads it. A one-line element is whole: brackets in its
      // quoted attributes are data (LANG-004), so it closes nothing around it.
      if (oneTag && makesKoma(oneTag)) continue
      // A whole bracket line read as a tag is a one-line form, element or text, never an opener.
      const o = one && (oneTag || missingColon(one[1] ?? '')) ? null : openingAt(j, depth)
      if (o) {
        if (o.inlineEnd !== undefined) {
          j = o.last
          continue
        }
        if (rawKomaTag(o.tag.name)) {
          const end = rawEnd(o.last, depth)
          if (end < 0) return false
          j = end
          continue
        }
        depth++
        const inner = o.content ? src.slice(o.content.from, o.content.to) : ''
        j = o.last
        fence = fenceOpen(inner)?.mark ?? (inner.trim() === '$$' ? '$$' : null)
      } else if (
        (CLOSER.test(structureLine(raw, depth - 1, ']').text) || inlineClose(raw) !== undefined) &&
        --depth === outerDepth
      )
        return true
    }
    return false
  }
  return { rawEnd, openingAt, closes }
}
