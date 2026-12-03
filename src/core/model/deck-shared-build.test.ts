import { expect, it } from 'vitest'
import { analyzeSource } from '../lang/parser'
import { buildDeck } from './deck'

const SOURCE = '===\ntitle: Shared\n===\n\n[title: One]\n\n[main: Words]\n'

it('RND-014: the same text and inputs give the deck already built, whatever deck came before', () => {
  const first = buildDeck(SOURCE)
  expect(buildDeck(SOURCE, first)).toBe(first)
  // Reusing a previous deck never changes the result, so a different previous gives it too.
  expect(buildDeck(SOURCE)).toBe(first)
  expect(buildDeck(SOURCE, first, { komaAnalysis: analyzeSource(SOURCE) })).toBe(first)
})

it('RND-014: any input that differs builds the deck again, and it equals a fresh build', () => {
  const layouts = { banner: { title: [0, 0, 100, 20] as const } }
  const first = buildDeck(SOURCE, undefined, { komaLayouts: layouts })
  expect(buildDeck(`${SOURCE}x`, first, { komaLayouts: layouts })).not.toBe(first)
  const again = buildDeck(SOURCE, undefined, { komaLayouts: layouts })
  expect(again).not.toBe(first)
  expect(again).toEqual(first)
  // Equal-looking but different objects are different inputs: the deck is built again.
  expect(buildDeck(SOURCE, undefined, { komaLayouts: { ...layouts } })).not.toBe(again)
  const files = new Map([['a.css', 'p {}']])
  const withFiles = buildDeck(SOURCE, undefined, { cssFiles: files })
  expect(buildDeck(SOURCE, undefined, { cssFiles: new Map(files) })).not.toBe(withFiles)
  const plain = buildDeck(SOURCE)
  const asTheme = buildDeck(SOURCE, undefined, { themeDocument: true })
  expect(asTheme).not.toBe(plain)
  expect(buildDeck(SOURCE, undefined, { animationFreeTheme: './t' })).not.toBe(asTheme)
})
