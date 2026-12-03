/** CSS declarations within the shared Koma attribute tokens. */
import { parser as cssParser } from '@lezer/css'
import type { CssRole } from '../../core/lang/ast/source-roles'
import type { StandardSpan } from '../../core/lang/format/highlight-standard'
import { quoted } from '../../core/lang/parser/tag'
import type { Token } from '../../core/lang/tokens'

const cssKinds: Readonly<Partial<Record<string, CssRole>>> = {
  PropertyName: 'css-property',
  ValueName: 'css-value',
  StringLiteral: 'css-value',
  NumberLiteral: 'css-number',
  ColorLiteral: 'css-color',
  Callee: 'css-function',
  VariableName: 'css-variable',
  Important: 'css-important',
  Comment: 'css-comment',
  ':': 'css-punctuation',
  ';': 'css-punctuation',
  '(': 'css-punctuation',
  ')': 'css-punctuation',
  ',': 'css-punctuation',
  BinOp: 'css-punctuation',
}

/** Boundaries of the decoded characters in an authored JSON string, excluding its quotes. */
function quotedOffsets(raw: string): number[] {
  const offsets = [0]
  for (let n = 0; n < raw.length; ) {
    n += raw[n] === '\\' ? (raw[n + 1] === 'u' ? 6 : 2) : 1
    offsets.push(n)
  }
  return offsets
}

// Relative roles for a small, unchanged declaration can survive an edit elsewhere in its page.
const declarationCache = new Map<string, readonly StandardSpan<CssRole>[]>()

/** Parse one quoted style as CSS declarations and map each role back to the written value. */
function cssDeclarationSpans(value: string): readonly StandardSpan<CssRole>[] {
  const kept = declarationCache.get(value)
  if (kept) return kept
  const source = quoted(value)
  if (source === undefined) return []
  const offsets = value.includes('\\') ? quotedOffsets(value.slice(1, -1)) : undefined
  const out: StandardSpan<CssRole>[] = []
  cssParser.parse(`x{${source}}`).iterate({
    enter: (node) => {
      const kind = cssKinds[node.name]
      if (!kind) return
      const from = node.from - 2
      const to = node.to - 2
      if (from >= 0 && to <= source.length && to > from)
        out.push({ from: offsets?.[from] ?? from, to: offsets?.[to] ?? to, kind })
      return false
    },
  })
  if (value.length <= 4096) {
    if (declarationCache.size === 128) {
      const oldest = declarationCache.keys().next().value
      if (oldest !== undefined) declarationCache.delete(oldest)
    }
    declarationCache.set(value, out)
  }
  return out
}

/** Apply CSS roles only to the quoted value in an actual Koma style attribute. */
export function colorStyleTokens(source: string, tokens: readonly Token[]): readonly Token[] {
  if (!source.includes('style=')) return tokens
  const colored: Token[] = []
  for (const [index, token] of tokens.entries()) {
    const name = tokens[index - 2]
    const separator = tokens[index - 1]
    if (
      token.tag !== 'attr-string' ||
      name?.tag !== 'attr-name' ||
      separator?.tag !== 'separator' ||
      name.to !== separator.from ||
      separator.to !== token.from ||
      source.slice(name.from, separator.to) !== 'style='
    ) {
      colored.push(token)
      continue
    }
    const roles = cssDeclarationSpans(source.slice(token.from, token.to))
    const from = token.from + 1
    let position = token.from
    for (const { from: start, to: end, kind } of roles) {
      if (position < from + start)
        colored.push({ from: position, to: from + start, tag: token.tag })
      colored.push({ from: from + start, to: from + end, tag: kind })
      position = from + end
    }
    if (position < token.to) colored.push({ from: position, to: token.to, tag: token.tag })
  }
  return colored
}
