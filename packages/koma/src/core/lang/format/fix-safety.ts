import type { FindingCode } from '../core'

/**
 * Whether a finding's one fix (LANG-005) keeps what the deck means (CLI-010). A safe fix leaves
 * what is drawn, the structure (heading levels, element or text, notes, settings) and what is
 * read exactly as they were; `koma check --write` makes it. An unsafe fix may change one of
 * them, even where the page looks the same; it is made only when chosen one by one in the app,
 * or with `koma check --write --unsafe`.
 *
 * Every code whose findings can carry a `fix` is listed; a unit test fails when one is missing.
 */
export const FIX_SAFETY = {
  // The line's `h` has no effect: a line is drawn from end to end (INS-004).
  'line-no-height': 'safe',
  // Unused `label-at` / `label-side` on a line without label text has no effect (INS-018).
  'label-at-unused': 'safe',
  // The same string in quotes (LANG-036).
  'invalid-unquoted-scalar': 'safe',
  // The image's text, kept and not drawn, becomes the caption of a figure (LANG-034).
  'image-body': 'unsafe',
  // The held figure is drawn again, its caption's runs as paragraphs in one place (LANG-034).
  'figure-caption-split': 'unsafe',
  // An ellipse's `radius` has no effect: it has no corner (LANG-041).
  'radius-on-ellipse': 'safe',
  // A rectangle's `border-radius`, which had no effect, starts to round it as `radius` (LANG-041).
  // Its fixes that only take it out (an ellipse's, or beside a `radius`) say they are safe.
  'shape-border-radius': 'unsafe',
  // `##` is h4 and `#` is h3: the same look, another structure (LANG-011, LANG-017).
  'deep-heading': 'unsafe',
  // The held line becomes an element, and what it holds is drawn (LANG-006).
  'missing-colon': 'unsafe',
  // The held element, read again in the standard form, is drawn (LANG-004).
  'joined-tag': 'unsafe',
  // A typed `√` becomes maths, with the line over what it takes (LANG-011).
  'root-outside-math': 'unsafe',
  // A `---` drawn as text becomes a rule (LANG-011).
  'dashes-not-rule': 'unsafe',
  // A tab-indented line drawn as text becomes an element (LANG-019).
  'tab-indent': 'unsafe',
  // The notes lose their first line, and the page's settings gain a duration (LANG-029).
  'notes-time': 'unsafe',
  // A look that had no effect as an attribute starts to apply in `style` (LANG-004).
  'presentation-attribute': 'unsafe',
  // The lone `:`, drawn as text, is removed (LANG-030).
  'empty-definition': 'unsafe',
} as const satisfies Partial<Record<FindingCode, 'safe' | 'unsafe'>>

/** Whether a finding's own fix keeps the meaning: as the finding says, else as its code's do. */
export function findingFixIsSafe(finding: { code: string; safe?: boolean | undefined }): boolean {
  return finding.safe ?? fixIsSafe(finding.code)
}

/** Whether a fix of findings with `code` keeps the meaning; a code not listed is not safe. */
export function fixIsSafe(code: string): boolean {
  return (FIX_SAFETY as Partial<Record<string, 'safe' | 'unsafe'>>)[code] === 'safe'
}
