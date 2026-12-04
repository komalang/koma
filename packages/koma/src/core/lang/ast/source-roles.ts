/** Embedded colours on source ranges the Koma scanner has already admitted. */
import type { StandardSpan } from '../format/highlight-standard'

export type TeXRole = 'tex-command' | 'tex-bracket' | 'tex-operator' | 'tex-number' | 'tex-comment'

const texKinds = /\\\\|\\(?:[A-Za-z]+|[^\s\\])|%[^\r\n]*|[{}[\]]|[_^&]|\d+(?:\.\d+)?/g

/** TeX control words and symbols, leaving ordinary math characters to its base colour. */
export function texSpans(source: string): StandardSpan<TeXRole>[] {
  return [...source.matchAll(texKinds)].map((match) => {
    const value = match[0]
    let kind: TeXRole
    if (value === '\\\\' || '_^&'.includes(value)) kind = 'tex-operator'
    else if (value.startsWith('\\')) kind = 'tex-command'
    else if (value.startsWith('%')) kind = 'tex-comment'
    else if ('{}[]'.includes(value)) kind = 'tex-bracket'
    else kind = 'tex-number'
    return { from: match.index, to: match.index + value.length, kind }
  })
}

export type CssRole =
  | 'css-property'
  | 'css-value'
  | 'css-number'
  | 'css-color'
  | 'css-function'
  | 'css-variable'
  | 'css-punctuation'
  | 'css-important'
  | 'css-comment'
