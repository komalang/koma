/**
 * What each line of Koma text is (LANG-002 to LANG-012). The reader builds the tree from this and
 * the tagger colours from it, so the two never disagree about what is structure.
 */

import { payloadMargin } from '../ast/payload'
import type { FindingCode } from '../core'
import { lineFeeds } from '../format/line-feeds'
import { isComment, komaReach, PAGE } from '../semantics/elements/koma-reach'
import { builtinKomaTag, rawKomaTag } from '../semantics/koma-tags'
import {
  CLOSER,
  inlineClose,
  missingColon,
  ONE_LINE,
  oneLineTag,
  structureLine,
  tabIndented,
} from './bracket-lines'
import type { At, Line, Scan } from './line-kinds'
import { fenceCloses, fenceOpen } from './markdown/markdown'
import { memoLines, memoOpener } from './memo-lines'
import { NOTE_RULE, noteLines } from './note-lines'
import {
  CSS_RULE,
  PAGE_SETTINGS_RULE,
  type ScopedBlock,
  scopedEnd,
  YAML_RULE,
} from './scoped-fences'
import { blockLines } from './setting-lines'
import { looksLikeKoma, makesKoma } from './tag'

/** Text lines said about that are still formatted as the text they are (LANG-011, LANG-019). */
export const SAID_AS_TEXT: ReadonlySet<FindingCode> = new Set<FindingCode>([
  'dashes-not-rule',
  'tab-indent',
])
/** `::: name`: a reserved declaration block (LANG-002). */
const NAMED_DECLARATION = /^:{3,}[ \t]+\S/
/** A line of dashes alone, indented: text, as `***` is the rule (LANG-011). */
const DASHES = /^[ \t]*-(?:[ \t]*-){2,}[ \t]*\r?$/

export function scanLines(written: string, part: 'file' | 'page' = 'file'): Scan {
  const src = lineFeeds(written)
  const texts = src.split('\n')
  let openFence: string | null = null
  let from = 0
  const at: At[] = texts.map((text, index) => {
    const line = { index, from, to: from + text.length, text }
    from = line.to + 1
    return line
  })
  const { rawEnd, openingAt, closes } = komaReach(texts, src, at)

  const lines: Line[] = []
  let i = 0
  let of: 'deck' | 'page' = part === 'file' ? 'deck' : 'page'
  let preamble = true
  let seenDeckYaml = false
  /** A page front matter holds at most one settings block (LANG-020). */
  let seenPageSettings = false
  /** How many komas are open on this page. */
  let depth = 0
  for (; i < texts.length; i++) {
    const original = texts[i] ?? ''
    const raw = i === 0 && original.startsWith('\ufeff') ? original.slice(1) : original
    const line = at[i] as At
    if (PAGE.test(raw)) {
      lines.push({ ...line, kind: 'page', bodyWithoutBlank: true })
      depth = 0
      openFence = null
      of = 'page'
      preamble = true
      seenPageSettings = false
      continue
    }
    const payload = raw.slice(payloadMargin(raw, depth))
    const code = fenceOpen(payload)
    if (openFence || code || raw.trim() === '$$') {
      preamble = false
      of = 'page'
      const before = openFence
      openFence ??= code?.mark ?? '$$'
      lines.push({ ...line, kind: 'fenced', fence: openFence === '$$' ? 'math' : 'code' })
      if (before && (before === '$$' ? raw.trim() === '$$' : fenceCloses(payload, before)))
        openFence = null
      continue
    }
    // Document settings have their own === fences; pages use --- separately.
    const headmatter =
      part === 'file' && of === 'deck' && preamble && !seenDeckYaml && YAML_RULE.test(raw)
    const pageSettings = PAGE_SETTINGS_RULE.test(raw)
    // `---` opens page settings only before the page's content (LANG-020). After it, the line
    // alone is an error and not drawn; what follows reads as it would without it.
    if (pageSettings && !preamble) {
      const end = line.to - (raw.endsWith('\r') ? 1 : 0)
      const block: ScopedBlock = {
        from: line.from,
        to: end,
        body: { from: end, to: end },
        closed: true,
        of: 'page',
      }
      lines.push({ ...line, kind: 'blocked', code: 'misplaced-settings', block })
      continue
    }
    // A `:::` with attributes opens a memo on the page (LANG-048), as `"""` opens notes.
    if (depth === 0 && memoOpener(raw)) {
      preamble = false
      of = 'page'
      i = memoLines(texts, at, src, i, lines)
      continue
    }
    // A named `::: name` block is reserved for future declarations (LANG-002): kept, said,
    // and isolated to its closing `:::`, so that closer never opens document CSS.
    if (depth === 0 && NAMED_DECLARATION.test(raw)) {
      const { end, closed } = scopedEnd(texts, i, true, false)
      const block: ScopedBlock = {
        from: line.from,
        to: closed ? (at[end]?.to ?? src.length) : (at[end]?.from ?? src.length),
        body: { from: at[i + 1]?.from ?? src.length, to: at[end]?.from ?? src.length },
        closed,
        of,
      }
      for (let k = i; k < (closed ? end + 1 : end); k++)
        lines.push({ ...(at[k] as At), kind: 'blocked', code: 'unsupported-declaration', block })
      i = closed ? end : end - 1
      continue
    }
    if (pageSettings || (depth === 0 && (headmatter || CSS_RULE.test(raw)))) {
      if (headmatter) seenDeckYaml = true
      const css = CSS_RULE.test(raw)
      const { end, closed } = scopedEnd(texts, i, css, pageSettings)
      if (pageSettings) of = 'page'
      const block: ScopedBlock = {
        from: line.from,
        to: closed ? (at[end]?.to ?? src.length) : (at[end]?.from ?? src.length),
        body: { from: at[i + 1]?.from ?? src.length, to: at[end]?.from ?? src.length },
        closed,
        of,
      }
      const repeated = pageSettings && seenPageSettings
      if (pageSettings) seenPageSettings = true
      // `:::` has no use (LANG-002): deck CSS is the deck settings' `css:`. A block is kept,
      // said, and isolated to its closing `:::`, in the preamble as on a page.
      if (css || !preamble || repeated || !closed) {
        const code = css
          ? 'misplaced-scoped-block'
          : !preamble || repeated
            ? 'misplaced-settings'
            : 'unclosed-settings'
        for (let k = i; k < (closed ? end + 1 : end); k++)
          lines.push({ ...(at[k] as At), kind: 'blocked', code, block })
      } else {
        lines.push({ ...line, kind: 'front', edge: 'open', of })
        blockLines(texts, at, i + 1, end, of, lines)
        lines.push({ ...(at[end] as At), kind: 'front', edge: 'close', of })
      }
      i = closed ? end : end - 1
      continue
    }
    // Notes are opaque to the outer grammar. Their local Markdown fences cannot leave
    // the next page fenced. Bare page boundaries always win over a missing closing mark.
    if (!depth && NOTE_RULE.test(raw)) {
      preamble = false
      of = 'page'
      i = noteLines(texts, at, src, i, lines)
      continue
    }
    // A comment is kept in the source and neither drawn nor exported (LANG-003).
    if (isComment(raw, depth)) {
      lines.push({ ...line, kind: 'comment' })
      continue
    }
    if (depth === 0 && preamble && !raw.trim()) {
      lines.push({ ...line, kind: 'blank' })
      continue
    }
    if (raw.trim()) {
      preamble = false
      of = 'page'
    }
    let finding: FindingCode | undefined
    let nameOnly: string | undefined
    const structure = structureLine(raw, depth)
    const bracket = line.from + structure.indent + (raw === original ? 0 : 1)
    const one = ONE_LINE.exec(structure.text)
    if (one) {
      const inner = one[1] ?? ''
      const tag = oneLineTag(inner)
      if (tag && makesKoma(tag)) {
        const rest = inner.slice(tag.contentAt)
        const separator = tag.colon
          ? Number(rest.startsWith(' '))
          : rest.length - rest.trimStart().length
        const start = bracket + 1 + tag.contentAt + separator
        const content = {
          from: start,
          to: tag.colon ? bracket + 1 + inner.length : start + rest.trim().length,
        }
        lines.push({
          ...line,
          kind: 'one',
          tag,
          bracket,
          content,
          close: bracket + 1 + inner.length,
        })
        continue
      }
      if (tag && looksLikeKoma(tag)) finding = 'missing-colon'
      // A name alone is text (LANG-006); a known tag's name likely left out its `:`.
      else if (tag?.name && builtinKomaTag(tag.name)) finding = 'name-without-colon'
      else if (tag?.name) nameOnly = tag.name
      else if (missingColon(inner)) finding = 'missing-colon'
    }
    // A whole bracket line read as a tag is a one-line form, never an opener (LANG-006).
    const open = one && (finding || nameOnly) ? null : openingAt(i, depth)
    if (open) {
      const { tag, content, last, inlineEnd } = open
      const tagEnd = last === i ? undefined : { index: last, to: (at[last] as At).to }
      const pushOpening = () => {
        lines.push({
          ...line,
          kind: 'open',
          tag,
          bracket,
          ...(content ? { content } : {}),
          ...(tagEnd ? { tagEnd } : {}),
          ...(tag.colon ? {} : { missing: true as const }),
        })
        const lastAttributeLine = inlineEnd === undefined ? last : last - 1
        for (let n = i + 1; n <= lastAttributeLine; n++)
          lines.push({ ...(at[n] as At), kind: 'attribute-line' })
      }
      if (inlineEnd !== undefined) {
        pushOpening()
        lines.push({
          ...(at[last] as At),
          kind: 'close',
          bracket: inlineEnd,
          inline: true,
          closesAttributeLine: true,
        })
        i = last
        continue
      }
      if (rawKomaTag(tag.name)) {
        const end = rawEnd(last, depth)
        if (end >= 0) {
          pushOpening()
          for (let n = last + 1; n < end; n++) lines.push({ ...(at[n] as At), kind: 'literal' })
          const closing = at[end] as At
          lines.push({ ...closing, kind: 'close', bracket: closing.from + depth * 2 })
          i = end
          continue
        }
      }
      if (!rawKomaTag(tag.name) && closes(i, depth)) {
        pushOpening()
        i = last
        depth++
        const first = content ? src.slice(content.from, content.to) : ''
        openFence = fenceOpen(first)?.mark ?? (first.trim() === '$$' ? '$$' : null)
        continue
      }
      finding = 'unclosed-element'
    }
    const closer = structureLine(raw, depth - 1, ']')
    if (CLOSER.test(closer.text)) {
      if (depth > 0) {
        lines.push({ ...line, kind: 'close', bracket: line.from + closer.indent })
        depth--
        continue
      }
      finding = 'stray-close-line'
    }
    const inline = depth > 0 ? inlineClose(raw) : undefined
    if (inline !== undefined) {
      lines.push({ ...line, kind: 'close', bracket: line.from + inline, inline: true })
      depth--
      continue
    }
    if (!finding && DASHES.test(raw)) finding = 'dashes-not-rule'
    if (!finding && tabIndented(raw, depth)) finding = 'tab-indent'
    lines.push(
      finding
        ? { ...line, kind: 'text', finding }
        : nameOnly
          ? { ...line, kind: 'text', name: nameOnly }
          : { ...line, kind: 'text' },
    )
  }
  return { lines, openFence }
}
