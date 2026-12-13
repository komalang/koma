// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { references, WIDTH } from '../render/fit/one-line-references.test-util'
import { fitSlot } from '../render/fit/slot-text'
import { fittedTextIn } from './text-fit-diagnostics'

const rects = Range.prototype.getClientRects

afterEach(() => {
  Range.prototype.getClientRects = rects
  vi.restoreAllMocks()
  document.body.replaceChildren()
})

/** Fits the footnotes, then draws their text, so what was made smaller is visible. */
function fitted(options: Parameters<typeof references>[0]) {
  const slot = references(options)
  fitSlot(slot)
  Range.prototype.getClientRects = () =>
    [DOMRect.fromRect({ width: 100, height: 20 })] as unknown as DOMRectList
  return slot
}

it('THM-024: slide footnotes made smaller only to stand on one line are not text-shrunk', () => {
  const slot = fitted({ natural: WIDTH / 0.82 })
  expect(Number(slot.dataset.fitLine)).toBeLessThan(1)
  expect(fittedTextIn(document.body)).toEqual([])
})

it('THM-024: footnotes on one line that ran out of the band at full size are text-shrunk', () => {
  const slot = fitted({ natural: WIDTH / 0.82, cap: 50 })
  expect(fittedTextIn(document.body)).toEqual([{ element: slot, share: Number(slot.dataset.fit) }])
})
