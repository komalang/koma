// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import { overflows } from './fit'

const rect = (top: number, bottom: number, width = 100) =>
  ({ top, bottom, left: 0, right: width, width, height: bottom - top }) as DOMRect
const originalRects = Range.prototype.getClientRects

afterEach(() => {
  Range.prototype.getClientRects = originalRects
  document.body.replaceChildren()
})

const size = (element: Element, scrollHeight: number, clientHeight: number) => {
  Object.defineProperty(element, 'scrollHeight', { value: scrollHeight })
  Object.defineProperty(element, 'clientHeight', { value: clientHeight })
}

/**
 * A figure fitted into a 0–756 area: its picture fills 0–682 and its caption 702–756, one line of
 * 54px whose glyphs reach 2px past it, as the drawn deck measured. `lines` is how many lines the
 * caption's text is drawn on; `captionBottom` where the caption's box ends.
 */
function figure({ lines = 1, captionBottom = 756 } = {}) {
  document.body.innerHTML = `<div class="slide"><div class="box koma" data-figure-fit="contain">
    <figure class="koma-figure"><div class="koma-figure-media"><img alt="Trend"></div>
    <figcaption><p style="line-height: 54px">Caption</p></figcaption></figure></div></div>`
  const slide = document.querySelector<HTMLElement>('.slide')
  const slot = document.querySelector<HTMLElement>('.koma')
  const media = document.querySelector<HTMLElement>('.koma-figure-media')
  const caption = document.querySelector<HTMLElement>('figcaption')
  const paragraph = document.querySelector<HTMLElement>('figcaption p')
  if (!slide || !slot || !media || !caption || !paragraph) throw new Error('Missing fixture')
  Object.defineProperty(slide, 'offsetWidth', { value: 1000 })
  slide.getBoundingClientRect = () => rect(0, 1000, 1000)
  // The whole figure reports 2px more than its area: the caption glyphs' reach.
  size(slot, 758, 756)
  slot.getBoundingClientRect = () => rect(0, 756)
  size(media, 682, 682)
  size(paragraph, 56, 54)
  caption.getBoundingClientRect = () => rect(702, captionBottom)
  const figureElement = slot.querySelector('figure')
  if (figureElement) figureElement.getBoundingClientRect = () => rect(0, 756)
  Range.prototype.getClientRects = () => {
    const rects = Array.from({ length: lines }, (_, i) => rect(702 + i * 54, 756 + i * 54))
    return Object.assign(rects, { item: (i: number) => rects[i] ?? null }) as DOMRectList
  }
  return slot
}

it('LYT-017: a fitted figure whose caption fits is not overflowing when only its glyphs reach past their line', () => {
  expect(overflows(figure())).toBe(false)
})

it('LYT-017: a fitted figure whose caption has more lines than room still overflows', () => {
  expect(overflows(figure({ lines: 2 }))).toBe(true)
})

it('LYT-017: a fitted figure whose caption runs out of the figure still overflows', () => {
  expect(overflows(figure({ captionBottom: 790 }))).toBe(true)
})
