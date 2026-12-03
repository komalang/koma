// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { buildDeck } from '../core/model/deck'
import { frameRoom, lineDrawnOn } from './picture-frame'
import { renderSlide } from './slide'

function drawn(source: string): HTMLElement {
  const slide = buildDeck(source, undefined).slides[0]
  if (!slide) throw Error('missing page')
  const host = document.createElement('div')
  host.innerHTML = renderSlide(slide, { images: new Map([['plot.png', 'blob:fictional']]) })
  return host
}

it('LANG-004: a figure’s line frames its picture, not its caption', () => {
  const host = drawn(
    '[figure src=plot.png x=5% y=30% w=40% style="border-width: 2px; border-style: solid; border-color: #d0d4da; border-radius: 6px; padding: 8px": Caption]\n',
  )
  const figure = host.querySelector<HTMLElement>('.koma[data-tag="figure"]')
  // The figure keeps the rest of its style; its line and corners go to its picture's frame.
  expect(figure?.style.borderWidth).toBe('')
  expect(figure?.style.borderStyle).toBe('')
  expect(figure?.style.borderRadius).toBe('')
  expect(figure?.style.padding).toBe('8px')
  const frame = figure?.querySelector<HTMLElement>('.koma-figure-media .koma-crop')
  expect(frame?.dataset.crop).toBe('0 0 0 0')
  expect(frame?.style.borderWidth).toBe('2px')
  expect(frame?.style.borderStyle).toBe('solid')
  expect(frame?.style.borderRadius).toBe('6px')
  expect(frame?.style.getPropertyValue('--crop-frame-across')).toBe('calc(2px + 2px)')
  expect(frame?.querySelector('img')?.getAttribute('src')).toBe('blob:fictional')
  // The caption is outside the frame.
  expect(frame?.contains(figure?.querySelector('figcaption') ?? null)).toBe(false)
  expect(figure?.querySelector('figcaption')?.textContent).toBe('Caption')
})

it('LANG-004: a cropped figure’s line goes round the part shown', () => {
  const host = drawn(
    '[figure src=plot.png x=5% y=30% w=40% crop="0 10% 0 0" style="border-bottom: 3px solid #2d287f": Caption]\n',
  )
  const frame = host.querySelector<HTMLElement>('.koma-crop')
  expect(frame?.dataset.crop).toBe('0 10% 0 0')
  expect(frame?.style.borderBottom).toBe('3px solid rgb(45, 40, 127)')
  expect(frame?.style.getPropertyValue('--crop-frame-down')).toBe('calc(0px + 3px)')
})

it('LANG-004: a figure with no line draws its picture as before, with no frame', () => {
  const host = drawn('[figure src=plot.png x=5% y=30% w=40% style="padding: 8px": Caption]\n')
  expect(host.querySelector('.koma-crop')).toBeNull()
  expect(host.querySelector('.koma-figure-media > img')).not.toBeNull()
})

it('LANG-004: a box keeps its line round all of it', () => {
  const host = drawn(
    '[box x=5% y=30% w=40% style="border-width: 2px; border-style: solid": Text]\n',
  )
  expect(host.querySelector<HTMLElement>('.koma[data-tag="box"]')?.style.borderWidth).toBe('2px')
})

it('LANG-004: the room a picture’s line takes, side by side, as CSS draws it', () => {
  expect(frameRoom('border-width:2px;border-style:solid')).toEqual({
    across: 'calc(2px + 2px)',
    down: 'calc(2px + 2px)',
  })
  // No line style draws no line, whatever its width.
  expect(frameRoom('border-width:4px')).toEqual({
    across: 'calc(0px + 0px)',
    down: 'calc(0px + 0px)',
  })
  expect(frameRoom('border-width:1px 2px 3px 4px;border-style:solid none')).toEqual({
    across: 'calc(0px + 0px)',
    down: 'calc(1px + 3px)',
  })
  expect(frameRoom('border-left:thick solid red;border-left-width:0.1em')).toEqual({
    across: 'calc(0.1em + 0px)',
    down: 'calc(0px + 0px)',
  })
  expect(frameRoom('border-style:solid;border-width:var(--line)')).toEqual({
    across: 'calc(var(--line) + var(--line))',
    down: 'calc(var(--line) + var(--line))',
  })
})

it('LANG-004: a figure’s line is read on its picture’s frame, any other element’s on itself', () => {
  const host = drawn(
    '[figure src=plot.png x=5% y=30% w=40% style="border-width: 2px; border-style: solid": Framed]\n[figure src=plot.png x=50% y=30% w=40%: Plain]\n[box x=5% y=5% w=40% style="border-width: 2px; border-style: solid": Box]\n',
  )
  const [framed, plain] = [...host.querySelectorAll<HTMLElement>('.koma[data-tag="figure"]')]
  const box = host.querySelector<HTMLElement>('.koma[data-tag="box"]')
  if (!framed || !plain || !box) throw Error('missing element')
  expect(lineDrawnOn(framed).matches('.koma-figure-media .koma-crop')).toBe(true)
  expect(lineDrawnOn(framed).style.borderTopWidth).toBe('2px')
  expect(lineDrawnOn(plain)).toBe(plain)
  expect(lineDrawnOn(box)).toBe(box)
})
