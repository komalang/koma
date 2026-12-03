/**
 * Markers (THM-008, LANG-028). A list's bullet is `none` or one symbol or emoji as a reader sees
 * it — one grapheme, so a flag or a skin-toned emoji counts as one. A callout's marker
 * (`marker=`) is one emoji, one symbol (⇒ ∴ ※ ✔ ⚠ ⓘ) or `none`; a text such as `Note` is not
 * a marker, and a text heading is written as a definition list instead (2026-11-17).
 */
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

const graphemesOf = (value: string) => [...graphemes.segment(value)].map((part) => part.segment)

export function isMarker(value: string): boolean {
  if (value === 'none') return true
  if (!value || /\s/u.test(value)) return false
  return graphemesOf(value).length === 1
}

/** The callout's marker when `marker=` is not written, or written as a text (LANG-028). */
export const CALLOUT_MARKER = '\u{1F4A1}'

/**
 * Whether one grapheme is an emoji or a symbol: a pictograph or keycap (`1️⃣`, `👍🏽`, `🇯🇵`), or
 * one character that is no letter or digit (⇒, ※, ？, !).
 */
function isSymbol(part: string): boolean {
  if (/\p{Extended_Pictographic}|\p{Regional_Indicator}|⃣/u.test(part)) return true
  return !/^[\p{L}\p{N}]/u.test(part)
}

/**
 * What a callout's `marker=` value is (LANG-028): `none`; a symbol, for one emoji or one
 * character that is not a letter or a digit; or a text, for anything else, which is drawn as 💡
 * and said with `text-marker`. Undefined for a value it cannot take (empty, or holding a line
 * break), said with `bad-value`.
 */
export function calloutMarkerKind(value: string): 'none' | 'symbol' | 'text' | undefined {
  if (value === 'none') return 'none'
  const trimmed = value.trim()
  if (!trimmed || /[\n\r]/u.test(value)) return undefined
  const parts = graphemesOf(trimmed)
  return parts.length === 1 && isSymbol(parts[0] ?? '') ? 'symbol' : 'text'
}

/** Whether a value is one a callout's marker draws: one emoji or symbol (LANG-028). */
export const isCalloutSymbol = (value: string) => calloutMarkerKind(value) === 'symbol'
