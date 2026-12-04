/**
 * A slide tool's YAML settings (IO-016): the document's frontmatter and a Slidev page's own
 * block, read as plain values. Settings that cannot be read are a warning, never a refusal.
 */
import { parse } from 'yaml'
import type { Reading } from './reading'

export type Settings = Readonly<Record<string, unknown>>

/** The YAML's top-level mapping; anything else, or YAML that does not parse, reads as none. */
export function readSettings(yaml: string | undefined, reading: Reading): Settings {
  if (!yaml?.trim()) return {}
  try {
    const value: unknown = parse(yaml)
    if (value && typeof value === 'object' && !Array.isArray(value)) return value as Settings
  } catch {
    // Said below.
  }
  reading.warn('tool-settings-unreadable', { tool: reading.label })
  return {}
}

/** A setting as one line of text, when it is a string or a number. */
export function settingText(value: unknown): string | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  if (typeof value !== 'string') return undefined
  const text = value.trim()
  return text || undefined
}

/** Settings a reader knows but Koma has nothing for, said once together; `page` for a page's. */
export function unread(
  keys: readonly string[],
  tool: string,
  reading: Reading,
  page = false,
): void {
  if (!keys.length) return
  const params = { tool, names: keys.join(', ') }
  if (page) reading.warn(keys.length === 1 ? 'tool-page-setting' : 'tool-page-settings', params)
  else reading.warn(keys.length === 1 ? 'tool-setting' : 'tool-settings', params)
}

/** Proportions written as `16/9`, `16:9` or one number; undefined for anything else. */
export function ratioOf(value: unknown): { width: number; height: number } | undefined {
  if (typeof value === 'number' && value > 0) return { width: value, height: 1 }
  const match = /^\s*(\d+(?:\.\d+)?)\s*[/:]\s*(\d+(?:\.\d+)?)\s*$/.exec(settingText(value) ?? '')
  return match ? { width: Number(match[1]), height: Number(match[2]) } : undefined
}
