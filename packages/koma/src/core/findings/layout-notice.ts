import type { Finding, FindingCode } from '../lang/core'
import { parseKoma } from '../lang/parser'

/**
 * The findings the toolbar says about layout and settings (THM, LANG-010, LANG-020). Each is
 * said as a whole sentence in the interface's language; what the finding carries as written,
 * such as a YAML error, follows as its details and is not translated.
 */
const NOTICES = {
  'unknown-layout': 'layoutUnknownLayout',
  'slot-not-in-layout': 'layoutSlotNotInLayout',
  'custom-layout-unresolved': 'layoutCustomUnresolved',
  'duplicate-slot': 'layoutDuplicateSlot',
  'bad-yaml': 'layoutBadYaml',
  'duplicate-setting': 'layoutDuplicateSetting',
  'bad-size': 'layoutBadSize',
  'reserved-setting': 'layoutReservedSetting',
  'bad-setting-line': 'layoutUnsupportedSetting',
  'setting-out-of-scope': 'layoutSettingOutOfScope',
  'unknown-setting': 'layoutUnknownSetting',
  'setting-not-applied': 'layoutSettingNotApplied',
  // Only a logo without alt text is said, and a logo is written in the settings.
  'missing-logo-alt': 'layoutMissingAlt',
  // Only in settings; on an element it is said in the source pane.
  'bad-value': 'layoutBadValue',
} as const satisfies Partial<Record<FindingCode, string>>

/** The words a layout notice is said in. */
export type LayoutKey = (typeof NOTICES)[keyof typeof NOTICES] | 'layoutBadTime'

export const LAYOUT_NOTICES: Partial<Record<FindingCode, LayoutKey>> = NOTICES

/** Findings said in the toolbar only when they are in settings, and in the source pane otherwise. */
export const TOOLBAR_IN_SETTINGS_ONLY: ReadonlySet<FindingCode> = new Set(['bad-value'])

/** Findings whose sentence already names what was written, so no details follow. */
const NO_DETAILS: ReadonlySet<FindingCode> = new Set(['reserved-setting'])

/** Where a line is: the deck's settings, a page's settings, a page, or only its line. */
export type LinePlace =
  | { of: 'deck-settings'; line: number }
  | { of: 'page-settings'; page: number; line: number }
  | { of: 'page'; page: number; line: number }
  | { of: 'line'; line: number }

/** A node of a parsed tree as far as a line's place reads it (KAST-001). */
interface PlacedNode {
  readonly type: string
  readonly position: {
    readonly start: { readonly line: number }
    readonly end: { readonly line: number }
  }
  readonly scope?: string
  readonly children?: readonly PlacedNode[]
}

/**
 * A parsed tree as far as a line's place reads it: the bundled parser's tree and the published
 * `parse` of `@komalang/koma` alike (KAST-001, FP-029).
 */
export interface PlacedTree {
  readonly children: readonly PlacedNode[]
}

/** The place of a 1-based line in the text, by its parsed pages and settings (KAST-001). */
export function placeOfLine(tree: PlacedTree, line: number): LinePlace {
  const covers = (node: { position: { start: { line: number }; end: { line: number } } }) =>
    node.position.start.line <= line && line <= node.position.end.line
  // A page ends on the line the next one starts, so a line is the last page's that starts by it.
  let page = 0
  let found: { page: number; settings: boolean } | undefined
  for (const child of tree.children) {
    if (child.type === 'settings' && child.scope === 'document' && covers(child))
      return { of: 'deck-settings', line }
    if (child.type !== 'page') continue
    page++
    if (child.position.start.line > line) break
    if (covers(child))
      found = {
        page,
        settings: (child.children ?? []).some((node) => node.type === 'settings' && covers(node)),
      }
  }
  if (!found) return { of: 'line', line }
  return found.settings
    ? { of: 'page-settings', page: found.page, line }
    : { of: 'page', page: found.page, line }
}

/** The words a layout notice and its place are said in. */
type NoticeKey =
  | LayoutKey
  | 'placeDeckSettings'
  | 'placePageSettings'
  | 'placePage'
  | 'placeLine'
  | 'noticeDetails'
  | 'noticeAt'

type Say = (key: NoticeKey, values?: Record<string, string | number>) => string

/** The words for a place, said before what is wrong there. */
function sayPlace(place: LinePlace, say: Say): string {
  if (place.of === 'deck-settings') return say('placeDeckSettings', { line: place.line })
  if (place.of === 'page-settings')
    return say('placePageSettings', { page: place.page, line: place.line })
  if (place.of === 'page') return say('placePage', { page: place.page, line: place.line })
  return say('placeLine', { line: place.line })
}

/**
 * A layout or settings finding said for the toolbar or an embedded sample: where it is, what is
 * wrong in a whole sentence, then the written details. Returns undefined for any other finding,
 * and for a value finding that is not in settings.
 * `hints` are the words of the finding's hints, said after the sentence.
 */
export function layoutNotice(
  finding: Finding,
  source: string | PlacedTree,
  say: Say,
  hints: string[] = [],
): string | undefined {
  // A planned time says the form it takes (LANG-029).
  const time = finding.code === 'bad-value' && /^time(?:-total)?(?::|$)/.test(finding.detail ?? '')
  const key = time ? 'layoutBadTime' : LAYOUT_NOTICES[finding.code]
  if (!key) return undefined
  const tree = typeof source === 'string' ? parseKoma(source) : source
  const place = finding.line ? placeOfLine(tree, finding.line) : undefined
  if (
    TOOLBAR_IN_SETTINGS_ONLY.has(finding.code) &&
    place?.of !== 'deck-settings' &&
    place?.of !== 'page-settings'
  )
    return undefined
  const sentence = [say(key), ...hints].join(' ')
  const detail =
    finding.detail && !NO_DETAILS.has(finding.code)
      ? `${sentence}${say('noticeDetails', { detail: finding.detail })}`
      : sentence
  if (!place) return detail
  return say('noticeAt', { place: sayPlace(place, say), notice: detail })
}
