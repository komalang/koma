import { describe, expect, it } from 'vitest'
import { readText, readWritten } from '../core/lang/text'
import { buildDeck } from '../core/model/deck'
import { renderSlide } from './slide'

const SOURCE = '[title: Heading]\nLoose words on the page.\n\n[col:\nIn a column.\n]\n'

const drawn = (source: string) =>
  buildDeck(source)
    .slides.map((slide) => renderSlide(slide, { base: 'https://example.com/decks/talk.koma' }))
    .join('')

describe('LANG-008: bare text directly under a page', () => {
  it('draws the run and the column in source order', () => {
    const deck = buildDeck(SOURCE)
    const flow = deck.slides[0]?.content.flow ?? []
    expect(flow).toHaveLength(2)
    expect(flow[0]?.node.generated).toBe('unplaced-text')
    expect(flow[1]?.node.generated).toBeUndefined()
    const html = drawn(SOURCE)
    expect(html).toContain('Heading')
    expect(html).toContain('Loose words on the page.')
    expect(html).toContain('In a column.')
    expect(html.indexOf('Loose words on the page.')).toBeLessThan(html.indexOf('In a column.'))
  })

  it('preserves the generated box range for selection and placement', () => {
    const deck = buildDeck(SOURCE)
    const run = deck.slides[0]?.content.flow.find((part) => part.node.generated === 'unplaced-text')
    expect(run?.node.at).toMatchObject({
      from: SOURCE.indexOf('Loose'),
      to: SOURCE.indexOf('.\n\n[col') + 1,
    })
    expect(deck.slides[0]?.content.text).toBe(SOURCE)
  })

  it('reports the same findings through the language reader and deck builder', () => {
    const codes = (findings: { code: string }[]) => findings.map((finding) => finding.code)
    const read = codes(readText(SOURCE).findings)
    expect(codes(buildDeck(SOURCE).findings)).toEqual(read)
    expect(read).not.toContain('unplaced-content')
  })

  it('draws loose text and resolves a footnote defined in the same run', () => {
    const html = drawn('[main:\nSee this[^a].\n]\nLoose.\n[^a]: The note.\n')
    expect(html).toContain('Loose.')
    expect(html).toContain('The note.')
  })

  it('retains the footnote-only holder without drawing an empty bare-text box', () => {
    const source = '[main:\nSee this[^a].\n]\n[^a]: Only a note definition.\n'
    const deck = buildDeck(source)
    expect(
      deck.slides[0]?.content.flow.filter((part) => part.node.generated === 'unplaced-text'),
    ).toEqual([])
    expect(drawn(source)).toContain('Only a note definition.')
  })

  it('keeps the exact source and written tree when building again', () => {
    const written = JSON.stringify(readWritten(SOURCE).tree)
    const deck = buildDeck(SOURCE)
    expect(buildDeck(SOURCE, deck).slides[0]?.content.text).toBe(SOURCE)
    expect(JSON.stringify(readWritten(SOURCE).tree)).toBe(written)
  })
})
