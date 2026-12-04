import { type MemoLength, parseValue, type Value } from '../tree'
import { memoOpener } from './memo-lines'
import { ATTRIBUTE_ASSIGNMENT, quoted } from './tag'

export type { MemoLength }

export interface MemoAttributes {
  x?: MemoLength
  y?: MemoLength
  w?: MemoLength
  h?: MemoLength
  collapsed: boolean
  findings: { code: 'unknown-memo-attribute' | 'bad-value'; from: number; to: number }[]
}

const LENGTHS = new Set(['x', 'y', 'w', 'h'])

/**
 * A memo opener uses element attribute tokens with its own keys (LANG-048): `x`, `y`, `w` and
 * `h` in `%` or `px`, any sign or size for the place (the pasteboard around the page), and
 * `collapsed=true`. A value that is not one is `bad-value`; another key is kept and said.
 */
export function memoAttributes(line: string, from: number): MemoAttributes {
  const bom = line.startsWith('﻿') ? 1 : 0
  const read: MemoAttributes = { collapsed: false, findings: [] }
  for (const token of memoOpener(line.slice(bom)) ?? []) {
    const [, key = '', raw = ''] = ATTRIBUTE_ASSIGNMENT.exec(token.t) ?? []
    const written = raw.startsWith('"') ? (quoted(raw) ?? '') : raw
    const at = { from: from + bom + token.at, to: from + bom + token.at + token.t.length }
    if (LENGTHS.has(key)) {
      const value: Value = parseValue(written)
      const size = key === 'w' || key === 'h'
      if (
        value.type === 'length' &&
        (value.unit === '%' || value.unit === 'px') &&
        Number.isFinite(value.n) &&
        (!size || value.n > 0)
      )
        read[key as 'x' | 'y' | 'w' | 'h'] = { n: value.n, unit: value.unit }
      // A bare zero is the edge, as CSS reads it.
      else if (value.type === 'number' && value.n === 0 && !size)
        read[key as 'x' | 'y'] = { n: 0, unit: 'px' }
      else read.findings.push({ code: 'bad-value', ...at })
    } else if (key === 'collapsed') {
      if (written === 'true') read.collapsed = true
      else if (written !== 'false') read.findings.push({ code: 'bad-value', ...at })
    } else read.findings.push({ code: 'unknown-memo-attribute', ...at })
  }
  return read
}
