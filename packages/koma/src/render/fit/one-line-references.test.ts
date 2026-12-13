// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ONE_LINE_REFERENCES_MIN, onOneLine } from './one-line-references'
import { references, WIDTH } from './one-line-references.test-util'
import { fitSlot } from './slot-text'

afterEach(() => {
  vi.restoreAllMocks()
  document.body.replaceChildren()
})

const fitOf = (slot: HTMLElement) => Number(slot.dataset.fit ?? slot.dataset.fitLine ?? 1)

describe('slide footnotes prefer one line (THM-024)', () => {
  it('leaves footnotes already on one line at their size', () => {
    const slot = references({ natural: 500 })
    expect(onOneLine(slot)).toBe(true)
    fitSlot(slot)
    expect(slot.dataset.fit).toBeUndefined()
    expect(slot.dataset.fitLine).toBeUndefined()
    expect(slot.getAttribute('style')).toBeNull()
  })

  it('sets wrapped footnotes on one line at the largest share that keeps them there', () => {
    // One line takes 0.82 of their size: not the 0.72 floor, nor fitting's 0.5.
    const slot = references({ natural: WIDTH / 0.82 })
    fitSlot(slot)
    expect(slot.dataset.fit).toBeUndefined()
    expect(fitOf(slot)).toBeGreaterThan(0.815)
    expect(fitOf(slot)).toBeLessThanOrEqual(0.82)
    expect(onOneLine(slot)).toBe(true)
  })

  it('keeps footnotes that need two lines at the floor at their size while they fit', () => {
    const slot = references({ natural: WIDTH / (ONE_LINE_REFERENCES_MIN - 0.05) })
    fitSlot(slot)
    expect(slot.dataset.fit).toBeUndefined()
    expect(slot.dataset.fitLine).toBeUndefined()
    expect(slot.getAttribute('style')).toBeNull()
  })

  it('still fits two lines that run out of the band by making them smaller', () => {
    const slot = references({ natural: WIDTH / 0.6, cap: 50 })
    fitSlot(slot)
    expect(slot.dataset.fitLine).toBeUndefined()
    // 2 * 26s + 13s fits 50 px, with its 1 px tolerance, up to s = 51 / 65.
    expect(fitOf(slot)).toBeLessThanOrEqual(51 / 65)
    expect(fitOf(slot)).toBeGreaterThan(0.5)
  })

  it('marks one line that also mends an overflow as fitted to fit', () => {
    const slot = references({ natural: WIDTH / 0.82, cap: 50 })
    fitSlot(slot)
    expect(slot.dataset.fitLine).toBeUndefined()
    expect(Number(slot.dataset.fit)).toBeGreaterThan(0.815)
  })

  it.each(['article', 'poster'])('leaves %s footnotes at their size', (kind) => {
    const slot = references({ natural: WIDTH / 0.82, kind })
    fitSlot(slot)
    expect(slot.dataset.fit).toBeUndefined()
    expect(slot.dataset.fitLine).toBeUndefined()
    expect(slot.getAttribute('style')).toBeNull()
  })
})
