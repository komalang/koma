// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { readKomaTheme } from '../core/lang/semantics/pages/koma-theme'
import { buildDeck } from '../core/model/deck'
import { compileKomaStyle } from '../core/model/koma-style'
import { renderSlide } from './slide'

it('uses a quoted WHATWG name in Koma and an escaped name in CSS without exposing DOM internals', () => {
  const theme = readKomaTheme('===\ntags: {"a-:x": {extends: box}}\n===\n')
  expect(theme.problems).toEqual([])
  const deck = buildDeck('["a-:x" x=10%: Visible]\n', undefined, {
    komaTags: theme.komaTags,
  })
  expect(deck.findings.filter((f) => f.code === 'unknown-tag')).toEqual([])
  const slide = deck.slides[0]
  if (!slide) throw Error('Missing page')
  const host = document.createElement('div')
  host.innerHTML = renderSlide(slide)
  const target = host.querySelector('.koma')
  expect(target?.getAttribute('data-tag')).toBe('a-:x')
  expect(target?.textContent).toContain('Visible')
  const compiled = compileKomaStyle('a-\\:x {color:red}', 'test')
  expect(compiled.problems).toEqual([])
  expect(compiled.css).toContain('[data-tag="a-:x"]')
})
