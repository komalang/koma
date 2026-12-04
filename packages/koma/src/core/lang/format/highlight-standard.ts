/** YAML's standard roles; Koma's scanner alone chooses where they may run. */
import { isMap, isScalar, isSeq, parseDocument } from 'yaml'

export type SettingRole =
  | 'setting-key'
  | 'setting-value'
  | 'setting-string'
  | 'setting-number'
  | 'setting-bool'
  | 'setting-null'
  | 'separator'
  | 'comment'
  | 'text'
export interface StandardSpan<T extends string> {
  from: number
  to: number
  kind: T
}

/** YAML's parsed scalars and CST punctuation, without using its values as renderer settings. */
export function settingSpans(source: string): StandardSpan<SettingRole>[] {
  const out: StandardSpan<SettingRole>[] = []
  const add = (from: number, to: number, kind: SettingRole) => {
    if (to > from) out.push({ from, to, kind })
  }
  const doc = parseDocument(source, { keepSourceTokens: true, strict: false, uniqueKeys: false })
  const values = (node: unknown, key = false) => {
    if (isScalar(node) && node.range) {
      const kind = key
        ? 'setting-key'
        : typeof node.value === 'number'
          ? 'setting-number'
          : typeof node.value === 'boolean'
            ? 'setting-bool'
            : node.value === null
              ? 'setting-null'
              : node.type === 'QUOTE_DOUBLE' || node.type === 'QUOTE_SINGLE'
                ? 'setting-string'
                : 'setting-value'
      add(node.range[0], node.range[1], kind)
    } else if (isMap(node)) {
      for (const item of node.items) {
        values(item.key, true)
        values(item.value)
      }
    } else if (isSeq(node)) {
      for (const item of node.items) values(item)
    }
  }
  values(doc.contents)
  const punctuation = new Set([
    'map-value-ind',
    'flow-map-start',
    'flow-map-end',
    'flow-seq-start',
    'flow-seq-end',
    'comma',
    'seq-item-ind',
  ])
  const concrete = (token: unknown) => {
    if (!token || typeof token !== 'object') return
    const obj = token as Record<string, unknown>
    if (typeof obj.offset === 'number' && typeof obj.source === 'string') {
      if (obj.type === 'comment') add(obj.offset, obj.offset + obj.source.length, 'comment')
      else if (typeof obj.type === 'string' && punctuation.has(obj.type))
        add(obj.offset, obj.offset + obj.source.length, 'separator')
    }
    for (const value of Object.values(obj)) {
      if (Array.isArray(value)) value.forEach(concrete)
      else if (value && typeof value === 'object') concrete(value)
    }
  }
  concrete(doc.contents?.srcToken)
  // Invalid or unsupported YAML stays visible source, even when its CST recovers incompletely.
  const covered = new Set<number>()
  for (const span of out) for (let i = span.from; i < span.to; i++) covered.add(i)
  for (const match of source.matchAll(/\S+/g)) {
    let from = -1
    for (let i = match.index; i <= match.index + match[0].length; i++) {
      if (i < match.index + match[0].length && !covered.has(i)) {
        if (from < 0) from = i
      } else if (from >= 0) {
        add(from, i, 'text')
        from = -1
      }
    }
  }
  return out.sort((a, b) => a.from - b.from)
}
