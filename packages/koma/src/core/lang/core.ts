/**
 * The core tree's findings, its shape check and its dump (LANG-013). The `.koma` file is the only
 * written form: the core has no text language of its own to read, and its dump
 * (`[head key=value … child …]`) is for tests and debugging only.
 */

import { writeValueList } from './parser/value-kinds'
import {
  type Attr,
  BLOCKS,
  type Child,
  INLINES,
  isContainer,
  isNode,
  type Node,
  nodes,
  text,
  type Value,
} from './tree'

/** What reading or checking found. The screen turns `code` into words (I18N). */
export interface Finding {
  level: 'error' | 'warning' | 'note'
  code: FindingCode
  line?: number
  detail?: string
  /** Document-relative UTF-16 source range, when a finding owns a precise raw run. */
  range?: { from: number; to: number }
  /** The one source change that repairs it, when there is exactly one (LANG-005). */
  fix?: { from: number; to: number; insert: string }
  /**
   * Whether this finding's fix keeps the meaning, when it differs from what its code's fixes
   * usually do (CLI-010): a fix that only removes what has no effect is safe.
   */
  safe?: boolean
  /** The source changes to choose from, when more than one repairs it: none is applied alone. */
  options?: { from: number; to: number; insert: string }[]
  /** What else the screen says with it (I18N): where the thing meant is written instead. */
  hints?: FindingHint[]
}
/**
 * A hint said with a finding: deck settings go in `===`; a value holding `:` is quoted;
 * page breaks are `+++` (LANG-003, LANG-020).
 */
export type FindingHint = 'deck-settings' | 'quote-colon' | 'page-break'
/**
 * Every code a finding may carry. Its level follows from what happens to the text it is about:
 * an error when export is refused or written content does not reach the output, a
 * warning when the output is made but may differ from what was meant, a note when it only informs.
 */
export const FINDING_CODES = [
  'animation-static',
  'font-unavailable',
  'csv-uneven',
  'unknown-tag',
  'custom-layout-unresolved',
  'complex-title-content',
  'css-file-unavailable',
  'misplaced-scoped-block',
  'misplaced-settings',
  'dashes-not-rule',
  'presentation-attribute',
  'line-no-height',
  'unknown-target',
  'line-end-overridden',
  'line-points-overridden',
  'line-label-content',
  'label-at-unused',
  'tab-indent',
  'root-outside-math',
  'delimiter-text-reserved',
  'unknown-note-attribute',
  'unknown-memo-attribute',
  // Only while bare text is hidden by the temporary switch in unplaced-text-mode.ts.
  'flow-over-slots',
  'root-not-container',
  'not-a-page',
  'duplicate-id',
  'unknown-head',
  'misplaced-child',
  'mixed-free-box',
  'bad-size',
  'name-without-colon',
  'missing-colon',
  'joined-tag',
  'bare-word',
  'unknown-attribute',
  'group-attribute',
  'empty-group',
  'reserved-setting',
  'unsupported-declaration',
  'citation-unsupported',
  'empty-span',
  'deep-heading',
  'unknown-class',
  'empty-definition',
  'unclosed-element',
  'stray-close-line',
  'unclosed-fence',
  'duplicate-slot',
  'theme-slot-no-geometry',
  'theme-slot-duplicate',
  'theme-layouts-unused',
  'type-not-set',
  'type-unused-feature',
  'duplicate-attribute',
  'missing-unit',
  'bad-unit',
  'zero-size',
  'bad-weight',
  'split-unresolved',
  'bad-value',
  'invalid-unquoted-scalar',
  'image-body',
  'figure-child-unsupported',
  'figure-caption-split',
  'figure-attribute-ignored',
  'chart-not-number',
  'chart-data-conflict',
  'chart-no-data',
  'role-contrast',
  'part-selector-unmatched',
  'legacy-page-grid',
  'radius-on-ellipse',
  'shape-border-radius',
  'text-marker',
  'unsupported-rotation',
  'step-effect-unused',
  'step-css-motion-not-exported',
  'duplicate-footnote',
  'unknown-layout',
  'slot-not-in-layout',
  'unclosed-settings',
  'bad-yaml',
  'bad-setting-line',
  'duplicate-setting',
  'setting-out-of-scope',
  'unknown-setting',
  'setting-not-applied',
  'missing-logo-alt',
  'unclosed-notes',
  'unclosed-memo',
  'notes-time',
] as const
export type FindingCode = (typeof FINDING_CODES)[number]

/**
 * What the app draws only as a stand-in while it is edited (LANG-023): a weight that is not one,
 * rows that cannot share a height, notes and settings that cannot be read. `koma export`
 * refuses it, as check does, and writes nothing.
 */
export const UNRESOLVED: ReadonlySet<FindingCode> = new Set<FindingCode>([
  'bad-weight',
  'split-unresolved',
  'unclosed-notes',
  'unclosed-memo',
  'unclosed-settings',
  'bad-yaml',
  'duplicate-setting',
  'misplaced-scoped-block',
])

/**
 * What holds a source back from being read as written: settings, a reserved block or notes that
 * cannot be read, and tags no theme defines. Packaging, relocating resources and checking an
 * inserted fragment stop at these; text written without its `:` or `]` is read around them.
 */
export const HELD_BACK: ReadonlySet<FindingCode> = new Set<FindingCode>([
  'bad-yaml',
  'duplicate-setting',
  'unclosed-settings',
  'misplaced-settings',
  'misplaced-scoped-block',
  'unclosed-notes',
  'unclosed-memo',
  'unknown-tag',
  'css-file-unavailable',
  'root-not-container',
])

type Kind = 'text' | 'block' | 'inline' | string
const kindOf = (c: Child): Kind =>
  typeof c === 'string'
    ? 'text'
    : c.head === 'img' || c.head === 'raw'
      ? c.head
      : BLOCKS.has(c.head)
        ? 'block'
        : INLINES.has(c.head)
          ? 'inline'
          : c.head

/** What each head may hold. */
/** An image may stand as a block or sit in a line, as raw HTML may (Pandoc's Image, RawBlock and RawInline). */
const LINE: readonly Kind[] = ['inline', 'text', 'img', 'raw']
const HOLDS: Record<string, readonly Kind[]> = {
  container: ['container', 'block', 'img', 'raw'],
  p: LINE,
  h: LINE,
  ul: ['li'],
  ol: ['li'],
  li: [...LINE, 'block'],
  quote: ['block', 'img', 'raw'],
  pre: ['text'],
  eq: ['text'],
  img: [],
  table: ['tr'],
  tr: ['td', 'th'],
  td: LINE,
  th: LINE,
  hr: [],
  fn: [...LINE, 'block'],
  fnref: [],
  raw: ['text'],
  figure: [...LINE, 'block'],
  div: [...LINE, 'block', 'container'],
  br: [],
}

/** Checks the shape of a tree. Every finding is a warning: nothing is dropped. */
export function check(root: Node): Finding[] {
  const findings: Finding[] = []
  const say = (level: Finding['level'], code: FindingCode, at: Node, detail?: string) => {
    const f: Finding = { level, code }
    if (at.line !== undefined) f.line = at.line
    if (detail !== undefined) f.detail = detail
    findings.push(f)
  }
  if (root.head !== 'container') say('error', 'root-not-container', root, root.head)
  for (const c of nodes(root))
    if (!isContainer(c) || text(c, 'role') !== 'page') say('warning', 'not-a-page', c)
  const ids = new Set<string>()
  const walk = (n: Node) => {
    const id = text(n, 'id')
    if (id) {
      if (ids.has(id)) say('warning', 'duplicate-id', n, id)
      ids.add(id)
    }
    const holds = HOLDS[n.head] ?? (INLINES.has(n.head) ? LINE : null)
    if (!holds) say('warning', 'unknown-head', n, n.head)
    const known = (c: Child) => !isNode(c) || c.head in HOLDS || INLINES.has(c.head)
    for (const c of n.children) {
      // An unknown head is reported once, as unknown, not again as misplaced.
      if (holds && known(c) && !holds.includes(kindOf(c)))
        say(
          'warning',
          'misplaced-child',
          isNode(c) ? c : n,
          `${n.head}>${isNode(c) ? c.head : 'text'}`,
        )
    }
    if (n.head === 'container') {
      const hasContainer = n.children.some(isContainer)
      const hasText = n.children.some((c) => typeof c === 'string' || BLOCKS.has(c.head))
      if (hasContainer && hasText) say('warning', 'mixed-free-box', n)
    }
    for (const c of nodes(n)) walk(c)
  }
  walk(root)
  return findings
}

const quote = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`

export function printValue(v: Value): string {
  if (v.type === 'string') return quote(v.value)
  if (v.type === 'length') return `${v.n}${v.unit}`
  // A number keeps the way it was written (`+1`, `.5`), else its plain form (LANG-036).
  if (v.type === 'number') return v.written ?? String(v.n)
  // A list that cannot be read is printed as it was written.
  if (v.type === 'list') return v.problem ? (v.written ?? '()') : writeValueList(v.items)
  return v.value
}

/** A tree as text, to read in a test or while debugging; nothing reads it back. */
export function printNode(c: Child, indent = 0): string {
  if (typeof c === 'string') return quote(c)
  const head = [c.head, ...c.attrs.map(([k, v]: Attr) => `${k}=${printValue(v)}`)].join(' ')
  if (c.children.length === 0) return `[${head}]`
  const flat = `[${head} ${c.children.map((k) => printNode(k)).join(' ')}]`
  const tall = c.head === 'container' && c.children.some(isNode)
  if (!tall && !flat.includes('\n') && indent + flat.length <= 80) return flat
  const pad = ' '.repeat(indent + 2)
  return `[${head}${c.children.map((k) => `\n${pad}${printNode(k, indent + 2)}`).join('')}]`
}
