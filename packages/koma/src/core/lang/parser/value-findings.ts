/**
 * What a tag says about how its values are written (LANG-036, LANG-037): unquoted text of no
 * kind (`invalid-unquoted-scalar`, with the fix that quotes it) and a list that cannot be read
 * on an attribute that has no reader of its own to say so (`bad-value`).
 */
import type { Finding } from '../core'
import { ATTRIBUTE_ASSIGNMENT, type Tag } from './tag'
import {
  holdsExpression,
  isValueList,
  readValueList,
  takesList,
  unquotedScalarKind,
} from './value-kinds'

/** Length attributes say a value of no kind themselves (`missing-unit`, `bad-unit`). */
const LENGTHS: ReadonlySet<string> = new Set(['x', 'y', 'w', 'h', 'x1', 'y1', 'x2', 'y2'])

export function valueFindings(src: string, h: Tag, tagFrom: number, line: number): Finding[] {
  const findings: Finding[] = []
  const left = new Set(h.problems.map((problem) => problem.token))
  for (const token of h.tokens.slice(1)) {
    const m = ATTRIBUTE_ASSIGNMENT.exec(token.t)
    if (!m || left.has(token)) continue
    const key = m[1] ?? ''
    const raw = m[2] ?? ''
    const from = tagFrom + token.at
    const to = from + token.t.length
    const at = line + (src.slice(tagFrom, from).match(/\n/g)?.length ?? 0)
    const range = { from, to }
    const valueFrom = from + key.length + 1
    if (isValueList(raw)) {
      // An attribute that takes a list says one it cannot read where it reads it. Elsewhere a
      // list that cannot be read, or one holding an expression, is said here (LANG-037).
      const list = readValueList(raw)
      if (!takesList(key) && ('problem' in list || holdsExpression(list.items)))
        findings.push({ level: 'warning', code: 'bad-value', line: at, detail: key, range })
    } else if (!raw.startsWith('"') && unquotedScalarKind(raw) === undefined && !LENGTHS.has(key))
      findings.push({
        level: 'warning',
        code: 'invalid-unquoted-scalar',
        line: at,
        detail: key,
        range,
        fix: { from: valueFrom, to, insert: JSON.stringify(raw) },
      })
  }
  return findings
}
