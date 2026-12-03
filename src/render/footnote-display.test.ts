import { JSDOM } from 'jsdom'
import { describe, expect, it } from 'vitest'
import { buildDeck } from '../core/model/deck'
import { readBundledCss } from './read-css.test-util'
import { renderSlide } from './slide'

const draw = (source: string) =>
  buildDeck(source, undefined).slides.map((slide) => new JSDOM(renderSlide(slide)).window.document)

describe('canonical footnote display', () => {
  it('LANG-024: preserves source labels in each page and retains unknown references', () => {
    const source =
      '[subtitle: A[^AM1] B[^AM1] C[^12] X[^unknown]]\n\n[main: Body[^1].]\n\n[^12]: First\n[^AM1]: Second\n[^1]: Third\n\n+++\n\n[subtitle: Again[^AM1]]\n\n[^AM1]: New page\n'
    const pages = draw(source)
    const [first, second] = pages
    if (!first || !second) throw new Error('Missing pages')
    expect([...first.querySelectorAll('.footnote-ref')].map((el) => el.textContent)).toEqual([
      'AM1',
      'AM1',
      '12',
      '1',
    ])
    expect([...first.querySelectorAll('.footnote-label')].map((el) => el.textContent)).toEqual([
      '12',
      'AM1',
      '1',
    ])
    expect(first.body.textContent).toContain('[^unknown]')
    expect(second.querySelector('.footnote-ref')?.textContent).toBe('AM1')
    expect(first.querySelector('[data-footnote-id="AM1"]')?.textContent).toBe('AM1')
  })
  it('LANG-024: duplicate definitions keep the label; presenter notes do not create one', () => {
    const [page] = draw(
      '[subtitle: A[^trial] B[^second]]\n\n[^trial]: One\n[^trial]: Duplicate\n[^second]: Two\n\n"""\n[^private]: Presenter only\n"""\n',
    )
    if (!page) throw new Error('Missing page')
    expect([...page.querySelectorAll('.footnote-label')].map((el) => el.textContent)).toEqual([
      'trial',
      'trial',
      'second',
    ])
    expect(page.body.textContent).not.toContain('Presenter only')
  })
  it('LANG-024: a definition on another page does not resolve this page', () => {
    const [first, second] = draw(
      '[subtitle: Missing[^AM1]]\n+++\n\n[subtitle: Present[^AM1]]\n[^AM1]: Note\n',
    )
    expect(first?.body.textContent).toContain('[^AM1]')
    expect(first?.querySelector('.footnote-ref')).toBeNull()
    expect(second?.querySelector('.footnote-ref')?.textContent).toBe('AM1')
  })
})

describe('links in footnotes', () => {
  it('LANG-024: a link in a footnote keeps its address and is drawn in the footnote text style', () => {
    const [page] = draw(
      '[main: See the source[^1] and [the site](https://example.com/body).]\n\n[^1]: From [the archive](https://example.com/archive).\n',
    )
    const link = page?.querySelector('.footnote a')
    expect(link?.getAttribute('href')).toBe('https://example.com/archive')
    expect(link?.textContent).toBe('the archive')
    expect(page?.querySelector('[data-slot="main"] a')?.getAttribute('href')).toBe(
      'https://example.com/body',
    )
    const css = readBundledCss(new URL('./slide.css', import.meta.url))
    const rule = /\.slide \.footnote a \{([^}]*)\}/.exec(css)?.[1] ?? ''
    expect(rule).toContain('color: inherit')
    expect(rule).toContain('text-decoration: none')
    // The body link look stays the link colour with an underline.
    const body = /\.slide a \{([^}]*)\}/.exec(css)?.[1] ?? ''
    expect(body).toContain('var(--koma-link-color)')
    expect(body).toContain('text-decoration: underline')
  })
})
