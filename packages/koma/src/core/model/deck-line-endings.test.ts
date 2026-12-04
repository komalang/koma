import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { ended, PIECES } from '../lang/format/line-endings.test-util'
import { buildDeck } from './deck'

const deckText = fc.array(fc.constantFrom(...PIECES), { maxLength: 14 }).map((p) => p.join(''))
/** Each page's parts and layout, whatever the length of the line breaks. */
const pagesOf = (text: string) =>
  buildDeck(text).slides.map((slide) => ({
    layout: slide.pageLayout,
    boxes: slide.content.boxes.length,
    flow: slide.content.flow.length,
    notes: slide.content.notes.length,
  }))

describe('LANG-003, KAST-001: the deck is the same whatever ends its lines', () => {
  it('a deck written with lone CRs builds exactly as with LF, at the same offsets', () => {
    fc.assert(
      fc.property(deckText, (lf) => {
        const cr = ended(lf, '\r')
        const [fromCr, fromLf] = [buildDeck(cr), buildDeck(lf)]
        expect(fromCr.slides).toEqual(fromLf.slides)
        expect(fromCr.findings).toEqual(fromLf.findings)
      }),
      { numRuns: 80 },
    )
  })

  it('a deck builds the same pages with LF, CRLF and CR', () => {
    fc.assert(
      fc.property(deckText, (lf) => {
        const [first, ...rest] = [lf, ended(lf, '\r\n'), ended(lf, '\r')].map(pagesOf)
        for (const other of rest) expect(other).toEqual(first)
      }),
      { numRuns: 80 },
    )
  })
})
