// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { buildDeck } from '../core/model/deck'
import { sizeCrop } from './crop'
import { renderSlide } from './slide'

function drawn(source: string) {
  const slide = buildDeck(source, undefined).slides[0]
  if (!slide) throw Error('missing page')
  const host = document.createElement('div')
  host.innerHTML = renderSlide(slide, { images: new Map([['plot.png', 'blob:fictional']]) })
  return host
}

it('LANG-004: a cropped figure with a height has a stand-in of the part kept, which the frame is drawn over', () => {
  const host = drawn('[figure src=plot.png x=5% y=30% w=43.5% h=44% crop="0 0 0 21.37%":]\n')
  const media = host.querySelector('.koma-figure-media')
  expect(media?.hasAttribute('data-cropped')).toBe(true)
  // The stand-in sits where the picture would and is sized as a picture is (slide.css).
  const stand = media?.querySelector<HTMLCanvasElement>(':scope > canvas.koma-crop-size')
  expect(stand?.getAttribute('aria-hidden')).toBe('true')
  // Before the picture's own size is known: the shares kept, across and down.
  expect([stand?.width, stand?.height]).toEqual([786, 1000])
  const frame = media?.querySelector<HTMLElement>(':scope > .koma-crop-room > .koma-crop')
  expect(frame?.dataset.crop).toBe('0 0 0 21.37%')
  expect(frame?.querySelector(':scope > img')?.getAttribute('src')).toBe('blob:fictional')
})

it('LANG-004: once the picture’s size is known, the stand-in takes the size of the part kept', () => {
  const host = drawn('[figure src=plot.png crop="10% 20% 30% 40%": A plot]\n')
  const frame = host.querySelector<HTMLElement>('.koma-crop')
  if (!frame) throw Error('not cropped')
  sizeCrop(frame, { width: 400, height: 200 })
  const stand = host.querySelector<HTMLCanvasElement>('canvas.koma-crop-size')
  expect([stand?.width, stand?.height]).toEqual([160, 120])
  const room = host.querySelector<HTMLElement>('.koma-crop-room')
  expect(room?.style.getPropertyValue('--crop-across-size')).toBe('160')
  expect(room?.style.getPropertyValue('--crop-down-size')).toBe('120')
})

it('LANG-004: a crop that cuts nothing, or a picture that cannot be drawn, is left whole', () => {
  expect(drawn('[figure src=plot.png crop="0":]\n').querySelector('.koma-crop')).toBeNull()
  const unsafe = drawn('[figure src="javascript:void(0)" alt="Gone" crop="10%":]\n')
  expect(unsafe.querySelector('.koma-crop, canvas')).toBeNull()
  expect(unsafe.querySelector('.koma-figure-media')?.textContent).toBe('Gone')
})
