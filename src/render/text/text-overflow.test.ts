// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import { horizontalTextOverflow } from './text-overflow'

const rect = (left: number, right: number) => ({ left, right, width: right - left }) as DOMRect
const originalRects = Range.prototype.getClientRects

afterEach(() => {
  Range.prototype.getClientRects = originalRects
  document.body.replaceChildren()
})

/** A column from 0 to 100 on an unscaled page, whose words are laid out as `lines` says. */
function column(text: string, lines: Record<string, DOMRect[]>) {
  document.body.innerHTML = `<div class="slide"><div class="koma"><p>${text}</p></div></div>`
  const slide = document.querySelector<HTMLElement>('.slide')
  const frame = document.querySelector<HTMLElement>('.koma')
  if (!slide || !frame) throw new Error('Missing fixture')
  Object.defineProperty(slide, 'offsetWidth', { value: 1000 })
  slide.getBoundingClientRect = () => rect(0, 1000)
  frame.getBoundingClientRect = () => rect(0, 100)
  Range.prototype.getClientRects = function (this: Range) {
    const rects = lines[this.toString()] ?? []
    return Object.assign([...rects], { item: (i: number) => rects[i] ?? null }) as DOMRectList
  }
  return frame
}

it('LYT-017: a space that hangs past the edge where a line wraps is not text overflowing', () => {
  // The browser reports the wrapped space as its own sliver past the right edge.
  const frame = column('within dB below', {
    within: [rect(0, 40)],
    dB: [rect(45, 98)],
    ' ': [rect(98, 104)],
    below: [rect(0, 30)],
    'within dB below': [rect(0, 98), rect(98, 104), rect(0, 30)],
  })
  expect(horizontalTextOverflow(frame)).toBe(false)
})

it('LYT-017: a word that runs past the edge is still text overflowing', () => {
  const frame = column('within unbreakable', {
    within: [rect(0, 40)],
    unbreakable: [rect(0, 130)],
    'within unbreakable': [rect(0, 40), rect(0, 130)],
  })
  expect(horizontalTextOverflow(frame)).toBe(true)
})
