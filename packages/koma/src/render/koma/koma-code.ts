/**
 * Koma code on a slide (RND-005, LANG-018): a fenced block in `koma` is coloured as the source pane
 * and komalang.org colour Koma text, with the same lexical tags and their light colours. A slide
 * keeps its look whatever the app's appearance (UI-004), so the colours are written on each span,
 * as Shiki writes its own, and reach HTML, PDF and PowerPoint as drawn.
 */
import { tokenize } from '../../core/lang/tokens'
import { escapeHtml } from '../html'
import { cssBodies, outside, tagStyles } from '../source-html'
import { colorStyleTokens } from '../styles/style-source'
import type { SourceStyle } from './koma-syntax'

/**
 * Each class's look in the light appearance: packages/koma/src/render/koma/koma-syntax.css with packages/koma/src/render/styles/interface-tokens.css's
 * light `--ui-syntax-*` values put in. The weight the code is set in (400) is left out, and the
 * pane's 600 is written 700: a slide's code faces have no 600 and would draw it at 700 anyway,
 * which `koma check` reports on every coloured block. A unit test reads both sheets, so the two
 * cannot drift apart.
 */
export const SLIDE_SYNTAX_LOOKS: Readonly<Record<string, string>> = {
  'koma-syntax-bracket': 'color:#616161',
  'koma-syntax-separator': 'color:#616161',
  'koma-syntax-front-rule': 'color:#616161;font-weight:700',
  'koma-syntax-page-break': 'color:#616161;font-weight:700',
  'koma-syntax-notes-rule': 'color:#616161;font-weight:700',
  'koma-syntax-memo-rule': 'color:#616161;font-weight:700',
  'koma-syntax-name': 'color:#0d6d66;font-weight:700',
  'koma-syntax-id': 'color:#7e22ce',
  'koma-syntax-class': 'color:#7e22ce',
  'koma-syntax-attr-name': 'color:#895307',
  'koma-syntax-flag': 'color:#895307',
  'koma-syntax-setting-key': 'color:#895307',
  'koma-syntax-attr-number': 'color:#1d4ed8',
  'koma-syntax-attr-string': 'color:#127034',
  'koma-syntax-setting-string': 'color:#127034',
  'koma-syntax-setting-value': 'color:#127034',
  'koma-syntax-setting-number': 'color:#1d4ed8',
  'koma-syntax-setting-bool': 'color:#0d6d66',
  'koma-syntax-setting-null': 'color:#0d6d66',
  'koma-syntax-comment': 'color:#666666',
  'koma-syntax-notes': 'color:#4d6074',
  'koma-syntax-notes-direction':
    'color:#666666;background:#f2f0eb;border-radius:4px;box-decoration-break:clone',
  'koma-syntax-notes-direction-mark': 'color:#616161',
  'koma-syntax-notes-aside': 'color:#666666',
  'koma-syntax-memo': 'color:#4d6074',
  'koma-syntax-code': 'color:#9a3412',
  'koma-syntax-code-block': 'color:#9a3412',
  'koma-syntax-math': 'color:#7e22ce',
  'koma-syntax-heading': 'color:#1e40af;font-weight:700',
  'koma-syntax-strong': 'font-weight:700',
  'koma-syntax-highlight': 'color:#1e40af',
  'koma-syntax-em': 'font-style:italic',
  'koma-syntax-strike': 'text-decoration:line-through',
  'koma-syntax-link': 'color:#1d4ed8',
  'koma-syntax-image': 'color:#1d4ed8',
  'koma-syntax-url': 'color:#1d4ed8;text-decoration:underline',
  'koma-syntax-mark': 'color:#616161',
  'tok-className': 'color:#7e22ce',
  'tok-labelName': 'color:#7e22ce',
  'tok-typeName': 'color:#0d6d66',
  'tok-tagName': 'color:#0d6d66',
  'tok-propertyName': 'color:#895307',
  'tok-variableName': 'color:#895307',
  'tok-number': 'color:#1d4ed8',
  'tok-keyword': 'color:#1d4ed8',
  'tok-string': 'color:#127034',
  'tok-atom': 'color:#127034',
  'tok-literal': 'color:#127034',
  'tok-comment': 'color:#666666',
  'tok-punctuation': 'color:#666666',
  'koma-syntax-tex-command': 'color:#0d6d66',
  'koma-syntax-css-function': 'color:#0d6d66',
  'koma-syntax-tex-bracket': 'color:#616161',
  'koma-syntax-css-punctuation': 'color:#616161',
  'koma-syntax-tex-operator': 'color:#895307',
  'koma-syntax-css-property': 'color:#895307',
  'koma-syntax-tex-number': 'color:#1d4ed8',
  'koma-syntax-css-number': 'color:#1d4ed8',
  'koma-syntax-tex-comment': 'color:#666666',
  'koma-syntax-css-comment': 'color:#666666',
  'koma-syntax-css-value': 'color:#127034',
  'koma-syntax-css-variable': 'color:#7e22ce',
  'koma-syntax-css-color': 'color:#7e22ce',
  'koma-syntax-css-important': 'color:#1e40af',
}

/** The look of a span with these classes, as the sheet gives it: later classes win. */
function lookOf(className: string): string {
  const looks = new Map<string, string>()
  for (const name of className.split(/\s+/))
    for (const declaration of SLIDE_SYNTAX_LOOKS[name]?.split(';') ?? []) {
      const [property = ''] = declaration.split(':')
      looks.set(property, declaration)
    }
  return [...looks.values()].join(';')
}

/** A coloured run of code: its offsets in the code and its inline CSS. */
export interface CodeToken {
  from: number
  to: number
  style: string
}

/** Koma text's coloured runs, in order and not overlapping, as a slide's code block draws them. */
export function komaCodeTokens(code: string): CodeToken[] {
  const css = cssBodies(code)
  const styles: SourceStyle[] = [
    ...outside(tagStyles(colorStyleTokens(code, tokenize(code))), css.ranges),
    ...css.styles,
  ].sort((a, b) => a.from - b.from)
  const tokens: CodeToken[] = []
  let at = 0
  for (const style of styles) {
    const from = Math.max(style.from, at)
    if (style.to <= from) continue
    const look = lookOf(style.className)
    if (!look) continue
    tokens.push({ from, to: style.to, style: look })
    at = style.to
  }
  return tokens
}

/** Koma text's coloured HTML, one string per line, as a slide's code block draws it. */
export function komaCodeLines(code: string): string[] {
  const tokens = komaCodeTokens(code)
  const lines: string[] = []
  let start = 0
  for (const text of code.split('\n')) {
    const end = start + text.length
    let html = ''
    let at = start
    for (const token of tokens) {
      // A run crossing a line, as a note or a block of code can, is drawn on each of its lines.
      const from = Math.max(token.from, at)
      const to = Math.min(token.to, end)
      if (to <= from) continue
      html += escapeHtml(code.slice(at, from))
      html += `<span style="${token.style}">${escapeHtml(code.slice(from, to))}</span>`
      at = to
    }
    lines.push(html + escapeHtml(code.slice(at, end)))
    start = end + 1
  }
  return lines
}
