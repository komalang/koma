// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { buildDeck } from '../core/model/deck'
import type { VectorImages } from './context'
import { renderSlide } from './slide'

const drawn = (source: string, images?: VectorImages) => {
  const deck = buildDeck(source, undefined, {})
  const slide = deck.slides[0]
  if (!slide) throw new Error('Missing page')
  const host = document.createElement('div')
  host.innerHTML = renderSlide(slide, images ? { images } : {})
  return { host, deck, slide }
}

it('AST-010: an image fades by the opacity its element writes in style, and only that element', () => {
  const { host } = drawn(
    '[box #photo x=10% y=10% w=20% style="opacity: 50%": ![Photo](a.svg)]\n[box #parent x=0 y=40% w=90% h=50%:\n[box #child x=0 y=0 w=20% style="opacity: 0": ![Child](d.svg)]\n]\n',
  )
  expect(host.querySelector<HTMLElement>('#photo')?.style.opacity).toBe('50%')
  expect(host.querySelector<HTMLImageElement>('#photo img')?.style.opacity).toBe('')
  expect(host.querySelector<HTMLElement>('#child')?.style.opacity).toBe('0')
  expect(host.querySelector<HTMLElement>('#parent')?.style.opacity).toBe('')
})

it('AST-010, LANG-004: an opacity attribute is a look with no effect, said with a fix to style', () => {
  const source = '[box #photo x=10% y=10% w=20% opacity=0.5: ![Photo](a.svg)]\n'
  const { host, deck } = drawn(source)
  expect(host.querySelector<HTMLElement>('#photo')?.style.opacity).toBe('')
  expect(host.querySelector<HTMLImageElement>('#photo img')?.style.opacity).toBe('')
  const said = deck.findings.find((f) => f.code === 'presentation-attribute')
  expect(said?.detail).toBe('opacity')
  const fix = said?.fix
  if (!fix) throw new Error('Missing fix')
  expect(source.slice(0, fix.from) + fix.insert + source.slice(fix.to)).toBe(
    '[box #photo x=10% y=10% w=20% style="opacity: 0.5": ![Photo](a.svg)]\n',
  )
})

it('AST-010: a PDF figure fades with its element without changing its paths, source or resource SVG', () => {
  const source = '[box #pdf x=10% y=10% w=20% style="opacity: 0.5": ![PDF](assets/a.pdf#page=2)]\n'
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><path d="M0 0L100 50"/></svg>'
  const images: VectorImages = Object.assign(new Map(), {
    vectors: new Map([['assets/a.pdf#page=2', svg]]),
  })
  const { host, slide } = drawn(source, images)
  expect(host.querySelector<HTMLElement>('#pdf')?.style.opacity).toBe('0.5')
  expect(host.querySelector<SVGElement>('#pdf svg')?.style.opacity).toBe('')
  expect(host.querySelector('path')?.getAttribute('d')).toBe('M0 0L100 50')
  expect(images.vectors?.get('assets/a.pdf#page=2')).toBe(svg)
  expect(slide.content.text).toBe(source)
})
