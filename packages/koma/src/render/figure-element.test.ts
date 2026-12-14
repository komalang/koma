// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { buildDeck } from '../core/model/deck'
import { renderSlide } from './slide'

it('draws a figure image, alt and caption while retaining its single selectable shell', () => {
  const source =
    '[figure #result x=10% y=20% w=40% h=30% src="assets/result.svg" alt="Trend": **Caption**]\n'
  const deck = buildDeck(source, undefined)
  const slide = deck.slides[0]
  if (!slide) throw Error('missing page')
  const host = document.createElement('div')
  host.innerHTML = renderSlide(slide, {
    images: new Map([['assets/result.svg', 'blob:fictional']]),
  })
  expect(host.querySelectorAll('.koma[data-tag="figure"]')).toHaveLength(1)
  expect(host.querySelector('figure img')?.getAttribute('src')).toBe('blob:fictional')
  expect(host.querySelector('figure img')?.getAttribute('alt')).toBe('Trend')
  expect(host.querySelector('figcaption strong')?.textContent).toBe('Caption')
  expect(slide.content.text).toBe(source)
})

it('never turns an unsafe image source or alt into executable markup', () => {
  const source =
    '[figure x=10% y=20% src="javascript:alert(1)" alt="<img onerror=alert(1)>": Caption]\n'
  const slide = buildDeck(source, undefined).slides[0]
  if (!slide) throw Error('missing page')
  const host = document.createElement('div')
  host.innerHTML = renderSlide(slide)
  expect(host.querySelectorAll('img')).toHaveLength(0)
  expect(host.querySelector('[onerror]')).toBeNull()
  expect(host.textContent).toContain('<img onerror=alert(1)>')
})
