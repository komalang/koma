// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { buildDeck } from '../core/model/deck'
import { checkThemeCss } from '../core/model/themes/theme-css'
import { buildHtml } from './html'

it('keeps case-insensitive style end tags inside exported CSS strings', async () => {
  const sheet = document.createElement('style')
  document.head.append(sheet)
  const css = sheet.sheet
  if (!css) throw new Error('CSSOM is unavailable')
  const theme = checkThemeCss(
    '.slide::before { content: "</STYLE><img id=escaped>"; }',
    'fictional',
  )
  expect(theme.problems).toEqual([])
  css.insertRule(theme.css)
  try {
    // The former case-sensitive replacement permits the HTML parser to close
    // the element: demonstrate the unsafe behavior without executing scripts.
    const formerlyEscaped = css.cssRules[0]?.cssText.replaceAll('</style', '<\\/style')
    const unsafe = new DOMParser().parseFromString(`<style>${formerlyEscaped}</style>`, 'text/html')
    expect(unsafe.querySelector('#escaped')).not.toBeNull()
    const deck = buildDeck('[title: Safe]\n', undefined)
    const html = await buildHtml(deck, { title: 'Fictional' })
    const result = new DOMParser().parseFromString(html, 'text/html')
    expect(result.querySelector('#escaped')).toBeNull()
    expect(result.head.querySelectorAll('style')).toHaveLength(2)
    expect(result.head.querySelector('style')?.textContent).toContain('\\3c /STYLE')
    expect(result.querySelector('.slide')).not.toBeNull()
  } finally {
    sheet.remove()
  }
})

it('keeps a mixed-case style end tag inert in Koma-scoped element CSS', async () => {
  const source =
    '===\ncss: |\n  title { --label: "</STYLE><img id=escaped>"; color: red }\n===\n[title: Safe]\n'
  const deck = buildDeck(source, undefined)
  const html = await buildHtml(deck, { title: 'Fictional' })
  const result = new DOMParser().parseFromString(html, 'text/html')
  expect(result.querySelector('#escaped')).toBeNull()
  expect(result.querySelector('[data-tag="title"]')).not.toBeNull()
  expect(result.querySelector('[data-koma-styles]')?.textContent).toContain('\\3c /STYLE')
})
