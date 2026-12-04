import { expect, it } from 'vitest'
import { buildDeck } from './deck'
import { anchorOf, asPageAnchor, findAnchoredPage } from './page-anchor'

const page = (title: string, settings = '') =>
  `+++\n${settings ? `---\n${settings}\n---\n` : ''}\n[title: ${title}]\n`
const deckOf = (...titles: string[]) => titles.map((title) => page(title)).join('\n')

/** The page `anchor` names in `source`. */
const find = (source: string, anchor: ReturnType<typeof anchorOf>) => {
  if (!anchor) throw Error('No anchor')
  return findAnchoredPage(source, buildDeck(source).slides, anchor)
}
const anchor = (source: string, index: number) => anchorOf(source, buildDeck(source).slides, index)

it('SLD-023: the same deck opens on the page it was left on', () => {
  const source = deckOf('One', 'Two', 'Three', 'Four', 'Five')
  expect(find(source, anchor(source, 3))).toBe(3)
})

it('SLD-023: pages added or removed before it still find the same page', () => {
  const before = deckOf('One', 'Two', 'Three', 'Four', 'Five')
  const kept = anchor(before, 3)
  expect(find(deckOf('Zero', 'Half', 'One', 'Two', 'Three', 'Four', 'Five'), kept)).toBe(5)
  expect(find(deckOf('One', 'Four', 'Five'), kept)).toBe(1)
  // Pages after it change nothing.
  expect(find(deckOf('One', 'Two', 'Three', 'Four'), kept)).toBe(3)
})

it('SLD-023: a page whose own text changed is found beside the pages around it', () => {
  const kept = anchor(deckOf('One', 'Two', 'Three', 'Four', 'Five'), 3)
  // Rewritten, with a page added before it: the page after the one before it.
  expect(find(deckOf('New', 'One', 'Two', 'Three', 'Four, rewritten', 'Five'), kept)).toBe(4)
  // Rewritten with the page before it also rewritten: the page before the one after it.
  expect(find(deckOf('New', 'One', 'Two', 'Three, too', 'Four, rewritten', 'Five'), kept)).toBe(4)
})

it('SLD-023: a page by its own id is found wherever it moved, even rewritten', () => {
  const source = [page('One'), page('Two', 'id: method'), page('Three')].join('\n')
  const kept = anchor(source, 1)
  expect(kept?.id).toBe('method')
  const moved = [page('Two, rewritten', 'id: method'), page('One'), page('Three')].join('\n')
  expect(find(moved, kept)).toBe(0)
})

it('SLD-023: a page that is gone opens the nearest page that is left', () => {
  const kept = anchor(deckOf('One', 'Two', 'Three', 'Four', 'Five'), 4)
  expect(find(deckOf('Other', 'Pages'), kept)).toBe(1)
  expect(find(deckOf('Other', 'Pages', 'Entirely', 'Here', 'Now', 'And', 'More'), kept)).toBe(4)
  expect(findAnchoredPage('', [], { index: 3, page: 'x' })).toBe(0)
})

it('SLD-023: of equal pages, the one nearest its old place', () => {
  const source = deckOf('Same', 'Other', 'Same', 'Other', 'Same')
  expect(find(source, anchor(source, 2))).toBe(2)
  expect(find(source, anchor(source, 4))).toBe(4)
})

it('SLD-023: a remembered anchor that is malformed is dropped', () => {
  expect(asPageAnchor(null)).toBeUndefined()
  expect(asPageAnchor('3')).toBeUndefined()
  expect(asPageAnchor({ index: -1, page: 'a' })).toBeUndefined()
  expect(asPageAnchor({ index: 1.5, page: 'a' })).toBeUndefined()
  expect(asPageAnchor({ index: 2 })).toBeUndefined()
  expect(asPageAnchor({ index: 2, page: 'a', before: 3, id: '' })).toEqual({ index: 2, page: 'a' })
  expect(asPageAnchor({ index: 2, page: 'a', after: 'b', id: 'x' })).toEqual({
    index: 2,
    page: 'a',
    after: 'b',
    id: 'x',
  })
})
