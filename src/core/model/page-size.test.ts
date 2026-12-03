import { describe, expect, it } from 'vitest'
import {
  isPaper,
  KIND_SIZES,
  readDocumentType,
  readPageSize,
  withKind,
} from '../lang/semantics/pages/page-size'
import { buildDeck } from './deck'
import { documentType, SLIDE_PAGE } from './page'

describe('page sizes', () => {
  it('PAGE-002: paper sizes become logical pixels at 96 per inch', () => {
    expect(readPageSize('A4')).toMatchObject({ width: 794, height: 1123 })
    expect(readPageSize('A0')).toMatchObject({ width: 3179, height: 4494 })
    expect(readPageSize('A5')).toMatchObject({ width: 559, height: 794 })
    expect(readPageSize('letter')).toMatchObject({ width: 816, height: 1056 })
  })

  it('PAGE-001: reads screen ratios, paper names with an orientation, and dimensions', () => {
    expect(readPageSize('16:9')).toEqual({ width: 1920, height: 1080 })
    expect(readPageSize('4:3')).toEqual({ width: 1440, height: 1080 })
    expect(readPageSize('a4')).toMatchObject({ width: 794, height: 1123 })
    expect(readPageSize('A4 landscape')).toMatchObject({ width: 1123, height: 794 })
    expect(readPageSize('A4 portrait')).toMatchObject({ width: 794, height: 1123 })
    expect(readPageSize('1189mm x 841mm')).toMatchObject({ width: 4494, height: 3179 })
    expect(readPageSize('1080 x 1920')).toEqual({ width: 1080, height: 1920 })
    expect(readPageSize('10cm × 5cm')).toMatchObject({ width: 378, height: 189 })
    expect(readPageSize('8.5in x 11in')).toMatchObject({ width: 816, height: 1056 })
    for (const value of ['huge', 'A4 sideways', '0 x 100', 'x 100', '']) {
      expect(readPageSize(value), value).toBeUndefined()
    }
  })

  it('PAGE-005: paper and lengths keep the size they were written in, for printing', () => {
    expect(readPageSize('A4')?.print).toEqual({ width: '210mm', height: '297mm' })
    expect(readPageSize('A4 landscape')?.print).toEqual({ width: '297mm', height: '210mm' })
    expect(readPageSize('letter')?.print).toEqual({ width: '215.9mm', height: '279.4mm' })
    expect(readPageSize('1189mm x 841mm')?.print).toEqual({ width: '1189mm', height: '841mm' })
    expect(readPageSize('8.5in x 11in')?.print).toEqual({ width: '8.5in', height: '11in' })
    // Screens and pixels print at their pixel size.
    expect(readPageSize('16:9')?.print).toBeUndefined()
    expect(readPageSize('1080 x 1920')?.print).toBeUndefined()
  })

  it("PAGE-001, PAGE-003: a size never makes a kind; the kind is the deck's own setting", () => {
    const kind = (size: string) => documentType(readPageSize(size) ?? SLIDE_PAGE)
    expect(['16:9', 'A4', 'A0', '1189mm x 841mm', '1080 x 1920'].map(kind)).toEqual(
      Array(5).fill('slide'),
    )
    const a0 = readPageSize('A0') ?? SLIDE_PAGE
    expect(withKind(a0, 'poster')).toEqual({ ...a0, kind: 'poster' })
    expect(withKind(SLIDE_PAGE, 'article').kind).toBe('article')
    expect(withKind(a0, undefined).kind).toBe('slide')
    expect(['slide', 'article', 'poster', ' poster '].map(readDocumentType)).toEqual([
      'slide',
      'article',
      'poster',
      'poster',
    ])
    expect(['document', 'slides', 'Document', 'report', ''].map(readDocumentType)).toEqual(
      Array(5).fill(undefined),
    )
    expect(withKind(a0, 'slides').kind).toBe('slide')
    expect(documentType(buildDeck('# A').page)).toBe('slide')
    expect(documentType(buildDeck('===\ntype: article\n===\n# A').page)).toBe('article')
    // The size is kept as written whatever the kind.
    const deck = buildDeck('===\ntype: poster\nsize: 16:9\n===\n# A')
    expect([deck.page.width, deck.page.height, deck.page.kind]).toEqual([1920, 1080, 'poster'])
  })

  it('PAGE-001: each kind offers its usual sizes first; paper is told from screens', () => {
    expect(KIND_SIZES).toEqual({
      slide: ['16:9', '4:3'],
      article: ['A4', 'A4 landscape', 'letter', 'A5'],
      poster: ['A0', 'A1', 'A2'],
    })
    for (const sizes of Object.values(KIND_SIZES))
      for (const size of sizes) expect(readPageSize(size)).toBeDefined()
    expect(
      ['A4', '10cm x 5cm', '8.5in x 11in'].map((s) => isPaper(readPageSize(s) ?? SLIDE_PAGE)),
    ).toEqual([true, true, true])
    expect(['16:9', '1080 x 1920'].map((s) => isPaper(readPageSize(s) ?? SLIDE_PAGE))).toEqual([
      false,
      false,
    ])
  })
})
