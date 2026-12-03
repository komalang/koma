/**
 * Koma text and other sources coloured as the source pane colours them (LANG-018), for any
 * page that shows source as text: the static samples, komalang.org and the embeds. The tags
 * come from the language's own tagger and the CSS parser's roles; only koma-syntax.css says
 * how each looks, so a sample and the source pane cannot differ.
 */
import { parser as cssParser } from '@lezer/css'
import { classHighlighter, highlightTree } from '@lezer/highlight'
import { deckCssSpans, readDeckCss } from '../core/lang/css/deck-css'
import type { Line } from '../core/lang/parser/lines'
import { type Token, tokenize } from '../core/lang/tokens'
import { syntaxClass } from './code/syntax-class'
import { escapeHtml } from './html'
import type { SourceStyle } from './koma/koma-syntax'
import { colorStyleTokens } from './styles/style-source'

interface Span {
  from: number
  to: number
}

/** A run of CSS, coloured by the CSS parser's roles (the `tok-*` classes), from `at` on. */
export function cssStyles(css: string, at = 0): SourceStyle[] {
  const out: SourceStyle[] = []
  highlightTree(cssParser.parse(css), classHighlighter, (from, to, className) => {
    out.push({ from: at + from, to: at + to, className })
  })
  return out
}

/**
 * The CSS a Koma text writes in its deck settings (`css: |`, LANG-002) and its colours. The CSS is
 * parsed whole and coloured where each of its lines sits; the indentation stays the settings'.
 */
export function cssBodies(
  text: string,
  lines?: readonly Line[],
): { ranges: Span[]; styles: SourceStyle[] } {
  const ranges: Span[] = []
  const styles: SourceStyle[] = []
  // Most texts write no CSS at all.
  if (!/^css[ \t]*:/m.test(text)) return { ranges, styles }
  for (const { css, at } of deckCssSpans(readDeckCss(text, lines))) {
    const starts: number[] = [0]
    for (let k = css.indexOf('\n'); k >= 0; k = css.indexOf('\n', k + 1)) starts.push(k + 1)
    const where = (offset: number) => {
      let line = starts.length - 1
      while (line > 0 && (starts[line] ?? 0) > offset) line--
      return (at[line] ?? 0) + offset - (starts[line] ?? 0)
    }
    for (let line = 0; line < at.length; line++) {
      const from = at[line] ?? 0
      const end = css.indexOf('\n', starts[line] ?? 0)
      const length = (end < 0 ? css.length : end) - (starts[line] ?? 0)
      if (length > 0) ranges.push({ from, to: from + length })
    }
    for (const style of cssStyles(css)) {
      // A style never crosses a line here: a role spanning lines is coloured line by line.
      let from = style.from
      while (from < style.to) {
        const line = css.indexOf('\n', from)
        const to = line < 0 || line >= style.to ? style.to : line
        if (to > from) styles.push({ ...style, from: where(from), to: where(to) })
        from = to + 1
      }
    }
  }
  return { ranges, styles }
}

/** Koma's own colours with the parts inside CSS bodies cut out, so the two never overlap. */
export function outside<T extends Span>(styles: readonly T[], ranges: readonly Span[]): T[] {
  if (!ranges.length) return [...styles]
  return styles.flatMap((style) => {
    let parts: T[] = [style]
    for (const range of ranges)
      parts = parts.flatMap((part) =>
        part.from >= range.to || range.from >= part.to
          ? [part]
          : [
              ...(part.from < range.from ? [{ ...part, to: range.from }] : []),
              ...(part.to > range.to ? [{ ...part, from: range.to }] : []),
            ],
      )
    return parts
  })
}

/** Text wrapped in one span per style; styles must not overlap. */
export function styledHtml(text: string, styles: readonly SourceStyle[]): string {
  let out = ''
  let at = 0
  for (const style of [...styles].sort((a, b) => a.from - b.from)) {
    if (style.from < at || style.to <= style.from) continue
    out += escapeHtml(text.slice(at, style.from))
    out += `<span class="${style.className}">${escapeHtml(text.slice(style.from, style.to))}</span>`
    at = style.to
  }
  return out + escapeHtml(text.slice(at))
}

/**
 * The tagger's tags as styles (LANG-018); text that is only text keeps the text's colour, as do
 * the words of text with classes, whose marks are coloured on their own (LANG-011).
 */
export const tagStyles = (tokens: readonly Token[]): SourceStyle[] =>
  tokens
    .filter((token) => token.tag !== 'text' && token.tag !== 'span')
    .map((token) => ({ from: token.from, to: token.to, className: syntaxClass(token.tag) }))

/**
 * Koma text as the source pane colours it: the tagger's tags and its CSS bodies' roles. A
 * caller that has read the text may pass its own styles (as `sourceStyles` gives, with the
 * heading roles, which carry no colour of their own).
 */
export function komaSourceHtml(
  text: string,
  styles: readonly SourceStyle[] = tagStyles(colorStyleTokens(text, tokenize(text))),
): string {
  const css = cssBodies(text)
  return styledHtml(text, [...outside(styles, css.ranges), ...css.styles])
}

/** A style sheet, as the source pane colours a CSS body. */
export const cssSourceHtml = (css: string): string => styledHtml(css, cssStyles(css))

/**
 * A shell command line: only its `#` comments are coloured, as a Koma comment is. The source
 * pane colours no other kind of thing a command line holds.
 */
export function shellSourceHtml(text: string): string {
  const styles: SourceStyle[] = []
  let at = 0
  for (const line of text.split('\n')) {
    const m = /(^|\s)#.*$/.exec(line)
    if (m) {
      const from = at + m.index + (m[1] ?? '').length
      styles.push({ from, to: at + line.length, className: syntaxClass('comment') })
    }
    at += line.length + 1
  }
  return styledHtml(text, styles)
}

/**
 * JSON, coloured as the settings between `===` lines are: keys, strings, numbers, and `true`,
 * `false` and `null`. Brackets and commas keep the text's colour, as a setting's punctuation.
 */
export function jsonSourceHtml(text: string): string {
  const styles: SourceStyle[] = []
  const token =
    /"(?:[^"\\]|\\.)*"(\s*:)?|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|\btrue\b|\bfalse\b|\bnull\b/g
  for (const m of text.matchAll(token)) {
    const word = m[0]
    const from = m.index
    if (m[1]) {
      const key = word.length - m[1].length
      styles.push({ from, to: from + key, className: syntaxClass('setting-key') })
    } else
      styles.push({
        from,
        to: from + word.length,
        className: syntaxClass(
          word.startsWith('"')
            ? 'setting-string'
            : word === 'null'
              ? 'setting-null'
              : /^[tf]/.test(word)
                ? 'setting-bool'
                : 'setting-number',
        ),
      })
  }
  return styledHtml(text, styles)
}

/** Source of a named language as the source pane would colour it; others stay plain text. */
export function sourceHtml(text: string, language: string): string {
  switch (language) {
    case 'koma':
      return komaSourceHtml(text)
    case 'css':
      return cssSourceHtml(text)
    case 'json':
      return jsonSourceHtml(text)
    case 'sh':
    case 'shell':
    case 'console':
      return shellSourceHtml(text)
    default:
      return escapeHtml(text)
  }
}
