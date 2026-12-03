/**
 * The figures a fixed-height, centred label is set by (RND-016): where its type's glyphs stand,
 * read from the face's own tables rather than from the ink of the characters typed, so a label
 * does not move as its text changes. Free of the DOM, so the sums are tested on their own.
 */

/** A face's vertical figures, in ems above (positive) or below (negative) the baseline. */
export interface GlyphMetrics {
  /** The top of a capital: OS/2 `sCapHeight`. */
  cap: number
  /** The top of the ideographic em box: the BASE table's `ideo` baseline plus one em. */
  ideoTop: number
  /** The bottom of the ideographic em box: the BASE table's `ideo` baseline. */
  ideoBottom: number
}

/** The figures for a face whose tables are not known (RND-016). */
export const FALLBACK_GLYPH_METRICS: GlyphMetrics = { cap: 0.7, ideoTop: 0.88, ideoBottom: -0.12 }

/**
 * The bundled text faces' figures, as their files give them (`TEXT_FONT_FAMILIES`, THM-001).
 * Every weight of a family has the same; a unit test reads them from the files again.
 */
export const TEXT_FACE_METRICS: Readonly<Record<string, GlyphMetrics>> = {
  'noto sans cjk jp': { cap: 0.733, ideoTop: 0.88, ideoBottom: -0.12 },
  'noto serif cjk jp': { cap: 0.729, ideoTop: 0.88, ideoBottom: -0.12 },
  'noto sans mono cjk jp': { cap: 0.733, ideoTop: 0.88, ideoBottom: -0.12 },
}

/** The figures of the first face a CSS `font-family` names, or the fallback's. */
export function glyphMetricsOf(fontFamily: string): GlyphMetrics {
  const [first = ''] = fontFamily.split(',')
  const name = first
    .trim()
    .replace(/^(["'])(.*)\1$/u, '$2')
    .toLowerCase()
  return TEXT_FACE_METRICS[name] ?? FALLBACK_GLYPH_METRICS
}

/** Ideographs, kana, Hangul, and the fullwidth and CJK symbols set in an em box. */
const CJK =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Bopomofo}　-〿・ー！-｠￠-￦]/u

/** A letter or digit set on the Latin baseline: Latin, Greek, Cyrillic, digits, not fullwidth. */
const LATIN = /[\p{L}\p{N}]/u

/**
 * How a line's glyphs stand (RND-016): `cjk` for a line of only ideographs, kana and fullwidth
 * symbols, set in the ideographic em box; `latin` for any line with a Latin letter or a digit in
 * it, mixed or not, and for one with neither, set from the cap height to the baseline.
 */
export function lineKindOf(text: string): 'latin' | 'cjk' {
  let cjk = false
  for (const character of text) {
    if (CJK.test(character)) cjk = true
    else if (LATIN.test(character)) return 'latin'
  }
  return cjk ? 'cjk' : 'latin'
}

/** Where a block of lines' glyphs start and end, from its first and last baselines. */
export interface GlyphLines {
  /** The first line's baseline, in pixels down from the frame's padding edge. */
  firstBaseline: number
  /** The last line's baseline, in the same pixels. */
  lastBaseline: number
  /** The text's size in pixels. */
  fontSize: number
  first: 'latin' | 'cjk'
  last: 'latin' | 'cjk'
  metrics: GlyphMetrics
}

/** The top of the first line's glyphs and the bottom of the last line's, in pixels. */
export function glyphBand(lines: GlyphLines): { top: number; bottom: number } {
  const { metrics, fontSize } = lines
  const rise = lines.first === 'latin' ? metrics.cap : metrics.ideoTop
  const fall = lines.last === 'latin' ? 0 : metrics.ideoBottom
  return {
    top: lines.firstBaseline - rise * fontSize,
    bottom: lines.lastBaseline - fall * fontSize,
  }
}

/**
 * How far down to move the lines so their glyphs' middle is the middle of the frame's content
 * box, which starts `contentTop` below its padding edge and is `contentHeight` tall (negative:
 * up).
 */
export function glyphShift(lines: GlyphLines, contentTop: number, contentHeight: number): number {
  const { top, bottom } = glyphBand(lines)
  return contentTop + contentHeight / 2 - (top + bottom) / 2
}

/**
 * The top and bottom insets of a PowerPoint text box centred down its frame (`anchor="ctr"`)
 * that move its text `shift` pixels down from the middle of `top` and `bottom` (RND-016):
 * centring puts the text halfway between the insets, so their difference grows by twice the
 * shift, on the side the text moves away from. Neither goes below its own.
 */
export function glyphInsets(
  top: number,
  bottom: number,
  shift: number,
): { top: number; bottom: number } {
  return shift >= 0 ? { top: top + 2 * shift, bottom } : { top, bottom: bottom - 2 * shift }
}
