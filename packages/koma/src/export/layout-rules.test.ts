// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import { buildDeck } from '../core/model/deck'
import { renderSlide } from '../render/slide'
import { scopedStyleProblems } from '../render/styles/scoped-styles'
import { buildHtml } from './html'

afterEach(() => {
  document.body.replaceChildren()
})

const source = [
  '===',
  'css: |',
  '  @layout content { main { font-size: 41px } col { font-size: 23px } }',
  '  @layout content { title { font-size: 77px } }',
  '===',
  '[title: Fictional]',
  '[main:',
  '1. First',
  '[col: Inner]',
  ']',
  '+++',
  '---',
  'layout: section',
  '---',
  '[title: Other]',
  '[main: 1. Untouched]',
  '',
].join('\n')

const sizes = (root: ParentNode) => {
  const size = (selector: string) => {
    const element = root.querySelector<HTMLElement>(selector)
    return element ? getComputedStyle(element).fontSize : 'missing'
  }
  return {
    title: size('[data-tag="title"]'),
    body: size('[data-tag="main"]'),
    col: size('[data-tag="col"]'),
  }
}

it("LANG-026: an @layout rule reaches the layout page's body and what it holds, as it reaches the title", async () => {
  const deck = buildDeck(source, undefined)
  expect(scopedStyleProblems(deck)).toEqual([])

  // The page as the canvas and PDF draw it, whose computed style PowerPoint reads too.
  const drawn = deck.slides.map((slide) => {
    document.body.innerHTML = renderSlide(slide)
    return sizes(document)
  })
  expect(drawn[0]).toEqual({ title: '77px', body: '41px', col: '23px' })
  expect(drawn[1]?.body).not.toBe('41px')
  expect(drawn[1]?.title).not.toBe('77px')

  // The HTML export carries the same rules for the same pages.
  const html = new DOMParser().parseFromString(
    await buildHtml(deck, { title: 'Fictional' }),
    'text/html',
  )
  document.head.innerHTML = [...html.querySelectorAll('style')].map((s) => s.outerHTML).join('')
  document.body.innerHTML = html.body.innerHTML
  const sections = [...document.querySelectorAll<HTMLElement>('section.slide')]
  expect(sections.map((section) => sizes(section).body)).toEqual(['41px', drawn[1]?.body])
})
