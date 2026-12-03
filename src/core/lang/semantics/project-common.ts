/**
 * What the deck head and each page share when they are projected from the Koma AST (LANG-013):
 * findings kept apart by kind, settings read from their YAML, and the lines both may hold.
 */

import type { Finding, FindingCode, FindingHint } from '../core'
import type { Line } from '../parser/lines'
import type { YamlBlock } from '../parser/yaml-blocks'
import { MOTION_SETTINGS } from './elements/motion'

/**
 * What one part of the deck finds, by kind. The deck says each kind for every part in turn: the
 * delimiter lines that hold text, then unreadable YAML, then mistyped values, then the rest.
 */
export interface PartFindings {
  /** Delimiter lines that hold text (LANG-003). */
  reserved: Finding[]
  /** Settings YAML that does not read (LANG-021). */
  yaml: Finding[]
  /** Setting values of a type their key does not take. */
  typed: Finding[]
  /** What the lines say, in the order they are written. */
  walk: Finding[]
}
export const partFindings = (): PartFindings => ({ reserved: [], yaml: [], typed: [], walk: [] })

export type Say = (
  level: Finding['level'],
  code: FindingCode,
  line: number,
  detail?: string,
) => void
export const sayInto =
  (findings: Finding[]): Say =>
  (level, code, line, detail) =>
    findings.push(detail === undefined ? { level, code, line } : { level, code, line, detail })

/** What the deck's block sets, and what a page's sets for that page alone (LANG-002, LANG-020). */
export const DECK_KEYS: ReadonlySet<string> = new Set([
  ...MOTION_SETTINGS,
  'title',
  'css',
  'size',
  'type',
  'theme',
  'lang',
  'layout',
  'paginate',
  'logo',
  'logo-alt',
  'total-duration',
  'functions',
])
export const PAGE_KEYS: ReadonlySet<string> = new Set([
  ...MOTION_SETTINGS,
  'layout',
  'id',
  'class',
  'theme',
  'lang',
  'paginate',
  'skip',
  'logo',
  'logo-alt',
  'duration',
  'style',
])
/** Keys of one scope written in the other's block. */
export const OUT_OF_SCOPE: ReadonlySet<string> = new Set([...DECK_KEYS, ...PAGE_KEYS])
/** A switch's value, as `paginate` takes it (LANG-002). */
export const BOOLEAN = /^(?:true|false)$/

/** One setting of a complete block: its key and value, and the line that writes it. */
export interface ProjectedSetting {
  key: string
  value: string
  text: string
  /** Where the value is written in the line. */
  valueAt: number
  /** Where the line starts in the file. */
  from: number
}

/**
 * A logo setting's value, or undefined when it is not one (LANG-025): an image needs a path or
 * `none`; an alt may be empty only in quotes, as plain and empty is null in YAML (LANG-021).
 */
export function logoValue(setting: ProjectedSetting, key: string): string | undefined {
  const quoted = /^["']/.test(setting.text.slice(setting.valueAt).trim())
  return setting.value !== '' || (key === 'logo-alt' && quoted) ? setting.value : undefined
}

/**
 * What else to say with unreadable settings YAML: a value holding `: ` reads as a key, and is
 * quoted; in a page's `---`, page breaks are `+++` (LANG-003, LANG-021).
 */
function yamlHints(block: YamlBlock): FindingHint[] {
  const hints: FindingHint[] = []
  if (/^[ \t]*[A-Za-z][\w-]*:[ \t]+[^'"\s#|>[{][^#\n]*?:(?:[ \t\r]|$)/m.test(block.parsed.source))
    hints.push('quote-colon')
  if (block.of === 'page') hints.push('page-break')
  return hints
}

/**
 * A complete settings block, read from its decoded YAML entries in the order they are written
 * (LANG-020, LANG-021): what does not read is said, and each setting of a type its key takes is
 * handed on with its line number.
 */
export function readSettings(
  block: YamlBlock,
  lines: readonly Line[],
  findings: PartFindings,
  take: (setting: ProjectedSetting, at: number) => void,
): void {
  for (const problem of block.parsed.problems) {
    const code = problem.code === 'DUPLICATE_KEY' ? 'duplicate-setting' : 'bad-yaml'
    const hints = code === 'bad-yaml' ? yamlHints(block) : []
    findings.yaml.push({
      level: 'error',
      code,
      line: problem.line,
      detail: problem.message,
      ...(hints.length ? { hints } : {}),
    })
  }
  const lineAt = new Map(lines.map((line) => [line.index + 1, line]))
  const entries = block.parsed.entries ?? []
  for (const entry of entries) {
    const line = lineAt.get(entry.line)
    if (!line) continue
    const key = entry.key
    const value = entry.value
    // The deck's `css:` may be a list and its `functions:` a mapping; each form is read on its
    // own (LANG-002, LANG-031).
    const known =
      (block.of === 'deck' ? DECK_KEYS : PAGE_KEYS).has(key) &&
      !(block.of === 'deck' && (entry.key === 'css' || entry.key === 'functions'))
    const bool = entry.key === 'paginate' || entry.key === 'skip'
    if (known && (bool ? typeof entry.value !== 'boolean' : typeof entry.value !== 'string')) {
      findings.typed.push({
        level: 'warning',
        code: 'bad-value',
        line: entry.line,
        detail: bool && typeof entry.value === 'string' ? `${key}: ${entry.value}` : key,
      })
      continue
    }
    take(
      {
        key,
        value:
          typeof entry.value === 'string' || typeof entry.value === 'boolean' ? String(value) : '',
        text: line.text,
        valueAt: line.kind === 'setting' ? line.valueAt : line.text.length,
        from: line.from,
      },
      line.index + 1,
    )
  }
}

/** A `+++`, `===` or `---` line with text after it: the text is kept for later (LANG-003). */
export function reservedDelimiter(line: Line, findings: PartFindings): void {
  if (
    (line.kind === 'page' || line.kind === 'front') &&
    /^\ufeff?(?:[+]{3,}|={3,}|-{3,})[ \t]+\S/.test(line.text)
  )
    findings.reserved.push({
      level: 'warning',
      code: 'delimiter-text-reserved',
      line: line.index + 1,
      range: { from: line.from, to: line.to },
    })
}

/** A block the scanner set apart (LANG-002, LANG-020): said once, from its first line. */
export function blockedLine(line: Extract<Line, { kind: 'blocked' }>, walk: Finding[]): void {
  if (line.from !== line.block.from) return
  if (walk.some((f) => f.code === line.code && f.range?.from === line.block.from)) return
  const range = { from: line.block.from, to: line.block.to }
  // A `---` after content: a rule is `***`, a page break `+++` (LANG-003, LANG-020).
  const after = line.code === 'misplaced-settings' && line.block.body.from === line.block.to
  const marker = /^\ufeff?-+/.exec(line.text)?.[0].replace(/^\ufeff/, '') ?? '---'
  const at0 = line.from + (line.text.startsWith('\ufeff') ? 1 : 0)
  walk.push({
    level: 'error',
    code: line.code,
    line: line.index + 1,
    range,
    ...(after
      ? {
          options: [
            { from: at0, to: at0 + marker.length, insert: '***' },
            { from: at0, to: at0 + marker.length, insert: '+++' },
          ],
        }
      : {}),
    ...(after || (line.code === 'unclosed-settings' && line.block.of === 'page')
      ? { hints: ['page-break' as const] }
      : {}),
  })
}
