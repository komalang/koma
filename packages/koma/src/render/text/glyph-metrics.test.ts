import { describe, expect, it } from 'vitest'
import { loaded } from '../../../../../tests/unit/time-limit'
import { TEXT_FONT_FAMILIES } from '../../core/model/text-font-roles'
import {
  FALLBACK_GLYPH_METRICS,
  type GlyphLines,
  glyphBand,
  glyphInsets,
  glyphMetricsOf,
  glyphShift,
  lineKindOf,
  TEXT_FACE_METRICS,
} from './glyph-metrics'
import { readMetrics } from './glyph-metrics.test-util'

describe('RND-016: the figures a label is centred by', () => {
  it(
    'RND-016: the bundled faces’ figures are their files’ OS/2 cap height and BASE ideographic box',
    async () => {
      // The faces koma carries; KomaDocs' serif face is checked on its side
      // (src/app/testing/serif-metrics.test.ts).
      const roles = { sans: [400, 500, 700], mono: [400, 700] } as const
      for (const [role, weights] of Object.entries(roles)) {
        const family = TEXT_FONT_FAMILIES[role as keyof typeof roles].toLowerCase()
        for (const weight of weights)
          expect(
            await readMetrics(`public/fonts/cjk/${role}-${weight}.woff2`),
            `${role}-${weight}`,
          ).toEqual(TEXT_FACE_METRICS[family])
      }
      // Five font files are unpacked and read: given room on a loaded machine.
    },
    loaded(60_000),
  )

  it('RND-016: a CSS font list takes its first face’s figures, and an unknown face the fallback', () => {
    expect(glyphMetricsOf('"Noto Sans CJK JP", system-ui, sans-serif').cap).toBe(0.733)
    expect(glyphMetricsOf("'Noto Serif CJK JP', serif").cap).toBe(0.729)
    expect(glyphMetricsOf('Noto Sans Mono CJK JP').cap).toBe(0.733)
    expect(glyphMetricsOf('Inter, "Noto Sans CJK JP"')).toBe(FALLBACK_GLYPH_METRICS)
    expect(glyphMetricsOf('')).toBe(FALLBACK_GLYPH_METRICS)
    expect(FALLBACK_GLYPH_METRICS).toEqual({ cap: 0.7, ideoTop: 0.88, ideoBottom: -0.12 })
  })

  it('RND-016: a line is Latin when it has a Latin letter or digit, ideographic when only CJK', () => {
    for (const text of ['TAG 01', 'tag', '準備 Q3', 'Q3 準備', '7', 'Ωmega', 'Привет', '—', ''])
      expect(lineKindOf(text), text).toBe('latin')
    for (const text of [
      '準備',
      'かな',
      'カタカナ・ー',
      '「準備」',
      '準備！',
      'ＴＡＧ０１',
      '한국어',
    ])
      expect(lineKindOf(text), text).toBe('cjk')
  })

  const lines = (first: 'latin' | 'cjk', last = first): GlyphLines => ({
    firstBaseline: 40,
    lastBaseline: 40,
    fontSize: 20,
    first,
    last,
    metrics: TEXT_FACE_METRICS['noto sans cjk jp'] ?? FALLBACK_GLYPH_METRICS,
  })

  it('RND-016: Latin stands from its cap height to its baseline, CJK fills its em box', () => {
    const latin = glyphBand(lines('latin'))
    expect(latin.top).toBeCloseTo(40 - 0.733 * 20, 6)
    expect(latin.bottom).toBe(40)
    const cjk = glyphBand(lines('cjk'))
    expect(cjk.top).toBeCloseTo(40 - 0.88 * 20, 6)
    expect(cjk.bottom).toBeCloseTo(40 + 0.12 * 20, 6)
    // Two lines: the first's top and the last's bottom, each by its own kind.
    const both = glyphBand({ ...lines('latin', 'cjk'), lastBaseline: 70 })
    expect(both.top).toBeCloseTo(40 - 0.733 * 20, 6)
    expect(both.bottom).toBeCloseTo(70 + 0.12 * 20, 6)
  })

  it('RND-016: the shift puts the glyphs’ middle at the middle of the content box', () => {
    // Content from 10 to 70: its middle is 40. Latin glyphs from 25.34 to 40, middle 32.67.
    const shift = glyphShift(lines('latin'), 10, 60)
    expect(shift).toBeCloseTo(40 - (40 - 0.733 * 20 + 40) / 2, 6)
    const { top, bottom } = glyphBand(lines('latin'))
    expect((top + shift + bottom + shift) / 2).toBeCloseTo(40, 6)
    // Fallback figures for a face whose tables are not known.
    const fallback = glyphShift({ ...lines('cjk'), metrics: FALLBACK_GLYPH_METRICS }, 0, 80)
    expect(fallback).toBeCloseTo(40 - (40 - 0.88 * 20 + 40 + 0.12 * 20) / 2, 6)
  })

  it('RND-016: PowerPoint’s insets differ by twice the shift, neither below its own', () => {
    expect(glyphInsets(8, 8, 2.5)).toEqual({ top: 13, bottom: 8 })
    expect(glyphInsets(8, 8, -1.5)).toEqual({ top: 8, bottom: 11 })
    expect(glyphInsets(0, 4, 0)).toEqual({ top: 0, bottom: 4 })
    for (const shift of [-3, -0.4, 0, 0.7, 5]) {
      const { top, bottom } = glyphInsets(6, 10, shift)
      // Centred between the insets in a frame of 60: the text's middle moves by the shift.
      expect((top + (60 - bottom)) / 2 - (6 + (60 - 10)) / 2).toBeCloseTo(shift, 6)
    }
  })
})
