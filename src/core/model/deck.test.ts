import { describe, expect, it } from 'vitest'
import { buildDeck, deckIndex, deckTitle, shownDeck, shownIndex } from './deck'

const SKIPPING = [
  '[title: One]',
  '+++',
  '---',
  'skip: true',
  '---',
  '[title: Two]',
  '+++',
  '[title: Three]',
  '',
].join('\n')

describe('skipping a page (SLD-008)', () => {
  it('SLD-008: reads skip from the page settings', () => {
    expect(buildDeck(SKIPPING).slides.map((slide) => slide.skip === true)).toEqual([
      false,
      true,
      false,
    ])
  })

  it('SLD-008: numbers only the pages that are shown', () => {
    const pages = buildDeck(SKIPPING).slides.map((slide) => slide.values?.page)
    expect(pages[0]).toBe(1)
    expect(pages[2]).toBe(2)
    expect(buildDeck(SKIPPING).slides.map((slide) => slide.values?.pages)).toEqual([2, 2, 2])
  })

  it('SLD-008: leaves the skipped pages out of what is presented and exported', () => {
    const deck = buildDeck(SKIPPING)
    expect(shownDeck(deck).slides.map((slide) => slide.content.text.trim())).toEqual([
      '[title: One]',
      '[title: Three]',
    ])
    expect(shownDeck(buildDeck('[title: Only]\n'))).toEqual(buildDeck('[title: Only]\n'))
  })

  it('SLD-008: starts presenting from the page shown, or the next one not skipped', () => {
    const deck = buildDeck(SKIPPING)
    expect([0, 1, 2].map((index) => shownIndex(deck, index))).toEqual([0, 1, 1])
    expect([0, 1].map((index) => deckIndex(deck, index))).toEqual([0, 2])
  })
})

describe('the deck title (SLD-010)', () => {
  it('SLD-010: is the name setting, else the words of the first title, else none', () => {
    expect(deckTitle(buildDeck('===\ntitle: Named\n===\n\n[title: Other]\n'))).toBe('Named')
    expect(deckTitle(buildDeck('[main: Text]\n\n[title: Spin *echoes*]\n'))).toBe('Spin echoes')
    expect(deckTitle(buildDeck('[main: Text]\n'))).toBeUndefined()
  })
})
