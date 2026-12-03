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
  '  page { background: #123456 }',
  '  page.dark { background: #010203 }',
  '  @layout section { page { background: #445566 } }',
  '===',
  '[title: Plain]',
  '+++',
  '---',
  'class: dark',
  '---',
  '[title: Dark]',
  '+++',
  '---',
  'layout: section',
  '---',
  '[title: Section]',
  '',
].join('\n')

it('LANG-020 LANG-026: page and page.class rules draw the page in HTML, PDF and PowerPoint', async () => {
  const deck = buildDeck(source, undefined)
  expect(scopedStyleProblems(deck)).toEqual([])

  // HTML: the page carries its class and layout, and its rules select them.
  const html = new DOMParser().parseFromString(
    await buildHtml(deck, { title: 'Fictional' }),
    'text/html',
  )
  const sections = [...html.querySelectorAll<HTMLElement>('section.slide')]
  expect(sections.map((section) => section.classList.contains('dark'))).toEqual([
    false,
    true,
    false,
  ])
  expect(sections[2]?.dataset.pageLayout).toBe('section')
  const sheet = [...html.querySelectorAll('[data-koma-styles]')].map((s) => s.textContent).join('')
  expect(sheet).toContain('.dark')
  expect(sheet).toContain('[data-page-layout="section"]')

  // PDF prints each page as the editor draws it.
  const printed = deck.slides.map((slide) => renderSlide(slide))
  expect(printed[1]).toMatch(/^<section class="slide dark"/)
  expect(printed[2]).toContain('data-page-layout="section"')

  // PowerPoint takes each page's background from the drawn page's computed style, as measuring
  // does: the same rules give it.
  const backgrounds = deck.slides.map((slide) => {
    document.body.innerHTML = renderSlide(slide)
    const section = document.querySelector<HTMLElement>('section.slide')
    return section ? getComputedStyle(section).backgroundColor : ''
  })
  expect(backgrounds).toEqual(['rgb(18, 52, 86)', 'rgb(1, 2, 3)', 'rgb(68, 85, 102)'])
})

it('LANG-020: @slide and @page-number are ordinary unknown at-rules, not applied', () => {
  for (const at of ['slide', 'page-number']) {
    const deck = buildDeck(
      `===\ncss: |\n  @${at} { background: #010203 }\n===\n[title: A]\n`,
      undefined,
    )
    const problems = scopedStyleProblems(deck).join(' ')
    expect(problems).toContain(`@${at} is not supported by this compiler`)
    expect(problems).not.toContain('page.class')
  }
})
