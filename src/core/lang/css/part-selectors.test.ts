import { expect, it } from 'vitest'
import { readText } from '../text'
import { readDeckCss } from './deck-css'
import { unmatchedPartSelectors } from './part-selectors'

const said = (css: string) =>
  readText(`===\ncss: |\n${css}===\n\n+++\n\n[main: A]\n`).findings.filter(
    (f) => f.code === 'part-selector-unmatched',
  )

it('LANG-038: a Markdown name in a form that selects nothing is said where it is written', () => {
  const source =
    '===\ncss: |\n  box { color: blue; }\n  ul { list-style-type: square; }\n===\n\n+++\n\n[main: A]\n'
  const [finding, ...more] = readText(source).findings.filter(
    (f) => f.code === 'part-selector-unmatched',
  )
  expect(more).toEqual([])
  expect(finding).toMatchObject({ level: 'warning', line: 4, detail: 'ul in ul' })
  expect(source.slice(finding?.range?.from, finding?.range?.to)).toBe('ul')
  for (const css of [
    '  box > li { color: red; }\n',
    '  strong { color: red; }\n',
    '  @layout cover { ol { color: red; } }\n',
    '  p ~ p { color: red; }\n',
    '  box li.x { color: red; }\n',
    '  :is(ul) { color: red; }\n',
    '  box :is(ul, li) { color: red; }\n',
    '  page p { color: red; }\n',
    '  page-number p { color: red; }\n',
  ])
    expect(said(css), css).toHaveLength(1)
})

it('LANG-038: the forms that select a part, and Koma elements, are not said', () => {
  for (const css of [
    '  li { list-style-type: square; }\n',
    '  box.tint p, callout li { color: red; }\n',
    '  p + ul, :is(p, ul) + :is(ol, dl) { margin-block-start: 0; }\n',
    '  table, caption, figcaption, code { color: red; }\n',
    '  h3 { margin-block-end: 0.3em; }\n',
  ])
    expect(said(css), css).toEqual([])
})

it('LANG-038: a CSS file the deck names is said on its css: line', () => {
  const source = '===\ncss: deck.css\n===\n\n+++\n\n[main: A]\n'
  expect(
    unmatchedPartSelectors(
      source,
      readDeckCss(source),
      new Map([['deck.css', 'ol { color: red; }\n']]),
    ),
  ).toEqual([
    {
      level: 'warning',
      code: 'part-selector-unmatched',
      line: 2,
      detail: 'ol in ol in deck.css',
    },
  ])
})
