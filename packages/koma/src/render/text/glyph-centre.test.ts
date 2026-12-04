// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { glyphShiftOf, setGlyphShift } from './glyph-centre'

it('RND-016: marking a label’s shift keeps its written style as written, for the HTML file', () => {
  const frame = document.createElement('div')
  frame.setAttribute('style', 'text-align:center;align-content:safe center')
  setGlyphShift(frame, -1.5)
  expect(frame.getAttribute('style')).toBe(
    'text-align:center;align-content:safe center;--koma-glyph-shift:-1.5px',
  )
  expect(frame.style.getPropertyValue('--koma-glyph-shift')).toBe('-1.5px')
  expect(glyphShiftOf(frame)).toBe(-1.5)
  setGlyphShift(frame, 2)
  expect(frame.getAttribute('style')).toBe(
    'text-align:center;align-content:safe center;--koma-glyph-shift:2px',
  )
  const bare = document.createElement('div')
  setGlyphShift(bare, 0.25)
  expect(bare.getAttribute('style')).toBe('--koma-glyph-shift:0.25px')
})
