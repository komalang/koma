/** `key: value` lines in the deck's and a page's settings block, as the YAML subset reads them (LANG-021). */

import type { At, Line } from './line-kinds'

/** `key: value` (LANG-021): a key, `:`, then a space or the end of the line. */
const SETTING = /^([A-Za-z][\w-]*):(?:[ \t]+(.*))?$/
/** A YAML comment line, read only inside a settings block. */
const YAML_COMMENT = /^\s*#/
/** What a settings block may hold that the subset does not read: an indented line, a list item. */
const YAML_OTHER = /^(?:[ \t]+\S|-(?:[ \t]|$))/

/**
 * A setting's value as the YAML subset reads it (LANG-021): every value a string, written plain
 * (up to a `#` after a space), in double quotes (`\"`, `\\`, `\n` and `\t`) or in single quotes
 * (`''` for one). What the subset does not read is reported and does nothing.
 */
function settingValue(raw: string): { value: string; problem?: 'bad-setting-line' } {
  const t = raw.trim()
  if (t.startsWith('#')) return { value: '' }
  const unread = { value: '', problem: 'bad-setting-line' as const }
  const after = (rest: string) => rest.trim() === '' || /^\s+#/.test(rest)
  if (t.startsWith('"')) {
    let value = ''
    for (let k = 1; k < t.length; k++) {
      const c = t[k]
      if (c === '"') return after(t.slice(k + 1)) ? { value } : unread
      if (c === '\\') {
        const e = t[++k]
        if (e === 'n') value += '\n'
        else if (e === 't') value += '\t'
        else if (e === '"' || e === '\\') value += e
        else return unread
      } else value += c
    }
    return unread
  }
  if (t.startsWith("'")) {
    let value = ''
    for (let k = 1; k < t.length; k++) {
      if (t[k] !== "'") value += t[k]
      else if (t[k + 1] === "'") value += t[++k]
      else return after(t.slice(k + 1)) ? { value } : unread
    }
    return unread
  }
  if (/^[|>{[&*!%@`]/.test(t)) return unread
  return { value: t.replace(/\s+#.*$/, '') }
}

/**
 * Where a setting's value is in its line, without a comment after it (LANG-021): a writer that
 * changes the value rewrites this alone.
 */
export function valueRange(text: string, valueAt: number): { from: number; to: number } {
  const raw = text.slice(valueAt).replace(/\r$/, '')
  if (raw.startsWith('#')) return { from: valueAt, to: valueAt }
  const quote = raw[0]
  if (quote === '"' || quote === "'") {
    for (let k = 1; k < raw.length; k++) {
      const c = raw[k]
      // `\` escapes in double quotes; `''` is one quote in single quotes.
      if (quote === '"' && c === '\\') k++
      else if (quote === "'" && c === "'" && raw[k + 1] === "'") k++
      else if (c === quote) return { from: valueAt, to: valueAt + k + 1 }
    }
    return { from: valueAt, to: text.length }
  }
  return { from: valueAt, to: valueAt + raw.replace(/\s+#.*$/, '').trimEnd().length }
}

/** The comment written after a setting's value, from its `#`, if there is one (LANG-021). */
export function trailingComment(text: string, valueAt: number): string | undefined {
  const after = text.slice(valueRange(text, valueAt).to).trim()
  return after.startsWith('#') ? after : undefined
}

/** What a line inside a settings block is, or null when it cannot be in one. */
function blockLine(raw: string): 'setting' | 'comment' | 'other' | 'blank' | null {
  if (!raw.trim()) return 'blank'
  if (YAML_COMMENT.test(raw)) return 'comment'
  if (SETTING.test(raw.replace(/\r$/, ''))) return 'setting'
  if (YAML_OTHER.test(raw)) return 'other'
  return null
}

/** The lines `from` to `to` (not included) of a settings block, as what they are. */
export function blockLines(
  texts: readonly string[],
  at: readonly At[],
  from: number,
  to: number,
  of: 'deck' | 'page',
  lines: Line[],
) {
  for (let k = from; k < to; k++) {
    const raw = texts[k] ?? ''
    const line = at[k] as At
    const kind = blockLine(raw)
    const setting = raw.replace(/\r$/, '')
    const m = kind === 'setting' ? SETTING.exec(setting) : null
    if (m) {
      const rest = m[2] ?? ''
      const valueAt = rest
        ? setting.length - rest.length + (rest.length - rest.trimStart().length)
        : setting.length
      lines.push({ ...line, kind: 'setting', key: m[1] ?? '', valueAt, of, ...settingValue(rest) })
    } else if (kind === 'other' || kind === null) lines.push({ ...line, kind: 'setting-other', of })
    else lines.push({ ...line, kind: kind === 'blank' ? 'blank' : 'comment' })
  }
}
