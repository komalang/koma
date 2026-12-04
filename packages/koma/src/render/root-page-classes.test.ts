import { expect, it } from 'vitest'
import { buildDeck } from '../core/model/deck'
import { compileKomaStyle } from '../core/model/koma-style'
import { renderSlide } from './slide'

it('LANG-020: page classes select the outer slide through document CSS only', () => {
  const source = [
    '===',
    'title: Example',
    'css: |',
    '  page.highlight { color: red }',
    '===',
    '---',
    'class: highlight',
    '---',
    '[title: First]',
    '+++',
    '[title: Next]',
    '',
  ].join('\n')
  const deck = buildDeck(source, undefined)
  expect(deck.slides).toHaveLength(2)
  expect(renderSlide(required(deck.slides[0]))).toContain('class="slide highlight"')
  expect(renderSlide(required(deck.slides[1]))).toContain('class="slide"')
  const css = compileKomaStyle('page.highlight { color: red }', 'example')
  expect(css.problems).toEqual([])
  expect(css.css).toContain(':where(.slide[data-koma-css="example"]).highlight')
  for (const selector of [
    'page#id',
    'page .child',
    'page:hover',
    'page.a.b',
    'page, title.a.b:hover',
    'page-number.highlight',
    'page-number#id',
  ])
    expect(
      compileKomaStyle(`${selector} { color: red }`, 'example').problems.length,
      selector,
    ).toBeGreaterThan(0)
})

function required<T>(value: T | undefined | null): T {
  if (value == null) throw Error('Missing fixture result')
  return value
}
