// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { komaSelectorToCss } from '../core/lang/css/style-selector'
import { buildDeck } from '../core/model/deck'
import { compileKomaStyle } from '../core/model/koma-style'
import { renderSlide } from './slide'

const drawn = (source: string) => {
  const slide = buildDeck(source).slides[0]
  if (!slide) throw Error('Expected a slide')
  const host = document.createElement('div')
  host.innerHTML = renderSlide(slide)
  return host
}

describe('LANG-011: text with classes is drawn as a span the CSS selects by its classes', () => {
  it('draws bracketed text with its written classes', () => {
    const span = drawn('[main: Status [Ready]{.chip .red} now]\n').querySelector('.koma-span')
    expect(span?.outerHTML).toBe(
      '<span class="koma-span" data-tag="span" data-koma-classes="tag red">Ready</span>',
    )
  })

  it('draws a form it does not read as its written text', () => {
    const host = drawn('[main: a {strong.x: y} and \\{.chip: z}]\n')
    expect(host.querySelector('.koma-span')).toBeNull()
    expect(host.textContent).toContain('{strong.x: y}')
    expect(host.textContent).toContain('{.chip: z}')
  })

  it('a class selects it, span.class selects it alone, and a tag never does', () => {
    expect(komaSelectorToCss({ classes: ['chip'] })).toBe(
      ':where(:is(.koma,.koma-span)[data-tag]:is([data-koma-classes~="chip"],[data-koma-classes~="tag"])):is(.koma-specificity,*)',
    )
    expect(komaSelectorToCss({ tag: 'span', classes: ['chip'] })).toBe(
      ':where(.koma-span[data-tag][data-tag="span"]:is([data-koma-classes~="chip"],[data-koma-classes~="tag"]))' +
        ':is(koma-specificity,*):is(.koma-specificity,*)',
    )
    expect(komaSelectorToCss({ tag: 'box', classes: ['chip'] })).toBe(
      ':where(.koma[data-tag][data-tag="box"][data-koma-classes~="chip"])' +
        ':is(koma-specificity,*):is(.koma-specificity,*)',
    )
  })

  it('the theme’s and the deck’s .chip rules reach the drawn label, the deck’s last', () => {
    const host = drawn('[main: [Ready]{.chip}]\n')
    const scope = 'classed'
    host.dataset.deckTheme = scope
    host.querySelector<HTMLElement>('.slide')?.setAttribute('data-koma-css', scope)
    const theme = compileKomaStyle(
      '.chip { font-weight: 700; color: rgb(1, 2, 3); }',
      scope,
      'theme',
    )
    const deck = compileKomaStyle('.tag { color: rgb(4, 5, 6); }', scope)
    expect(theme.problems).toEqual([])
    expect(deck.problems).toEqual([])
    const style = document.createElement('style')
    style.textContent = theme.css + deck.css
    document.head.append(style, host)
    const span = host.querySelector('.koma-span') as HTMLElement
    expect(getComputedStyle(span).fontWeight).toBe('700')
    expect(getComputedStyle(span).color).toBe('rgb(4, 5, 6)')
    style.remove()
    host.remove()
  })
})
