// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import { overflows } from './overflow'
import { fitSlot } from './slot-text'

const rect = (top: number, bottom: number, width = 400) =>
  ({ top, bottom, left: 0, right: width, width, height: bottom - top }) as DOMRect
const originalRects = Range.prototype.getClientRects

afterEach(() => {
  Range.prototype.getClientRects = originalRects
  document.body.replaceChildren()
})

const size = (element: Element, scrollHeight: number, clientHeight: number) => {
  Object.defineProperty(element, 'scrollHeight', { configurable: true, value: scrollHeight })
  Object.defineProperty(element, 'clientHeight', { configurable: true, value: clientHeight })
}

/** Each text block is drawn on `lines` lines of `lineHeight` from its own top. */
const drawLines = (lines: number, lineHeight: number) => {
  Range.prototype.getClientRects = function (this: Range) {
    const block = this.startContainer as Element
    const top = block.getBoundingClientRect?.().top ?? 0
    const rects = Array.from({ length: lines }, (_, i) =>
      rect(top + i * lineHeight, top + (i + 1) * lineHeight),
    )
    return Object.assign(rects, { item: (i: number) => rects[i] ?? null }) as DOMRectList
  }
}

/**
 * A page's references in its footer band, 900–960 inside a band laid out at 860–960: two
 * footnotes of one 26px line each, trimmed to 25px, as WebKit draws them. `overhang` is what
 * WebKit adds to scrollHeight for the trimmed glyphs' ink; `tops` where each footnote is drawn.
 */
function references({ overhang = 4, tops = [906, 935], lines = 1, clientHeight = 25 } = {}) {
  document.body.innerHTML = `<div class="slide"><div class="koma-page-footer">
    <div class="koma" data-slot="references">
      <p class="footnote" style="line-height: 26px">1. A cited paper</p>
      <p class="footnote" style="line-height: 26px">2. Another cited paper</p>
    </div></div></div>`
  const slide = document.querySelector<HTMLElement>('.slide')
  const band = document.querySelector<HTMLElement>('.koma-page-footer')
  const slot = document.querySelector<HTMLElement>('[data-slot="references"]')
  if (!slide || !band || !slot) throw new Error('Missing fixture')
  Object.defineProperty(slide, 'offsetWidth', { value: 1000 })
  slide.getBoundingClientRect = () => rect(0, 1000, 1000)
  band.getBoundingClientRect = () => rect(860, 960)
  slot.getBoundingClientRect = () => rect(900, 960)
  size(slot, 60 + overhang, 60)
  for (const [index, note] of [...slot.children].entries()) {
    const top = tops[index] ?? 0
    note.getBoundingClientRect = () => rect(top, top + clientHeight)
    size(note, clientHeight, clientHeight)
  }
  drawLines(lines, 26)
  return slot
}

it('AGE-1413 LYT-017: footnotes that fit their band do not overflow when WebKit counts trimmed glyph ink in scrollHeight', () => {
  expect(overflows(references())).toBe(false)
})

it('AGE-1413 LYT-017: fitting leaves footnotes that fit at their size instead of the smallest', () => {
  const slot = references()
  const before = slot.getAttribute('style')
  fitSlot(slot)
  expect(slot.getAttribute('style')).toBe(before)
})

it('AGE-1413 LYT-017: footnotes pushed above the band by its cap still overflow', () => {
  // Past `--koma-footer-max`, `align-content: end` pushes the first footnote above the slot.
  expect(overflows(references({ tops: [880, 935] }))).toBe(true)
})

it('AGE-1413 LYT-017: footnotes drawn past the bottom of the band still overflow', () => {
  expect(overflows(references({ tops: [906, 950] }))).toBe(true)
})

it('AGE-1413 LYT-017: a footnote cut short by whole lines still overflows', () => {
  // Three 26px lines in a 25px box: more than the trim hides.
  expect(overflows(references({ lines: 3 }))).toBe(true)
})

it('AGE-1413 LYT-017: more scrollHeight than glyph ink can add still overflows', () => {
  expect(overflows(references({ overhang: 20 }))).toBe(true)
})

/** A 200×80 shape whose one-line label (30px line) is trimmed on both edges (LANG-041). */
function shape({ overhang = 6, top = 28, lines = 1 } = {}) {
  document.body.innerHTML = `<div class="slide"><div class="frame">
    <div class="box koma shape" data-tag="box"><p style="line-height: 30px">Label</p></div>
  </div></div>`
  const slide = document.querySelector<HTMLElement>('.slide')
  const frame = document.querySelector<HTMLElement>('.frame')
  const slot = document.querySelector<HTMLElement>('.shape')
  const label = document.querySelector<HTMLElement>('.shape > p')
  if (!slide || !frame || !slot || !label) throw new Error('Missing fixture')
  Object.defineProperty(slide, 'offsetWidth', { value: 1000 })
  slide.getBoundingClientRect = () => rect(0, 1000, 1000)
  frame.getBoundingClientRect = () => rect(0, 1000, 1000)
  slot.getBoundingClientRect = () => rect(0, 80, 200)
  slot.style.height = '80px'
  size(slot, 80 + overhang, 80)
  label.getBoundingClientRect = () => rect(top, top + 22, 200)
  size(label, 22, 22)
  drawLines(lines, 30)
  return slot
}

it('AGE-1413 LANG-041: a trimmed shape label that fits does not overflow from its glyph ink', () => {
  expect(overflows(shape())).toBe(false)
})

it('AGE-1413 LANG-041: a shape label with more lines than its shape holds still overflows', () => {
  expect(overflows(shape({ lines: 4, top: -30 }))).toBe(true)
})
