// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { buildDeck } from '../core/model/deck'
import { setData, syncSlidePageClasses } from './slide'

it('LANG-020: drawn slide frames follow their page class and drop the previous page class', () => {
  const deck = buildDeck(
    '===\ntitle: Example\ncss: |\n  .koma { color: black }\n===\n\n---\nclass: highlight wide\n---\n[title: First]\n+++\n[title: Next]\n',
    undefined,
    {},
  )
  const section = document.createElement('section')
  section.className = 'slide stage-slide'
  syncSlidePageClasses(section, deck.slides[0])
  expect([...section.classList]).toEqual(['slide', 'stage-slide', 'highlight', 'wide'])
  syncSlidePageClasses(section, deck.slides[1])
  expect([...section.classList]).toEqual(['slide', 'stage-slide'])
  syncSlidePageClasses(section, undefined)
  expect([...section.classList]).toEqual(['slide', 'stage-slide'])
})

it('SRC-004: drawing a page again with the same classes and layout writes nothing to its frame', () => {
  const deck = buildDeck(
    '===\ntitle: Example\n===\n\n---\nclass: highlight\nlayout: section\n---\n[title: First]\n',
    undefined,
    {},
  )
  const section = document.createElement('section')
  syncSlidePageClasses(section, deck.slides[0])
  setData(section, 'slideFrom', '0')
  // A write of the same value still makes the browser work the page's style out again.
  const observer = new MutationObserver(() => {})
  observer.observe(section, { attributes: true })
  syncSlidePageClasses(section, deck.slides[0])
  setData(section, 'slideFrom', '0')
  setData(section, 'komaCss', undefined)
  expect(observer.takeRecords()).toEqual([])
  setData(section, 'slideFrom', '12')
  expect(observer.takeRecords().map((record) => record.attributeName)).toEqual(['data-slide-from'])
  expect(section.dataset.pageLayout).toBe('section')
  expect([...section.classList]).toEqual(['highlight'])
  observer.disconnect()
})
