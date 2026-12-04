import { describe, expect, it } from 'vitest'
import { fullSizeAdvice, fullSizeRoomOf, leastGrowth } from './text-fit-diagnostics'

describe('CLI-008, LYT-017: the room shrunk text needs at full size', () => {
  it('finds the least whole pixel that fits, rounding a fractional need up', () => {
    const tried: number[] = []
    const fits = (px: number) => {
      tried.push(px)
      return px >= 211.4
    }
    expect(leastGrowth(fits, 1600)).toBe(212)
    // A binary search: a handful of layouts, not one per pixel.
    expect(tried.length).toBeLessThanOrEqual(12)
  })

  it('says nothing when even all the room left on the page does not fit', () => {
    expect(leastGrowth((px) => px >= 500, 499.9)).toBeUndefined()
    expect(leastGrowth(() => true, 0.6)).toBeUndefined()
    expect(leastGrowth(() => true, -20)).toBeUndefined()
    expect(leastGrowth(() => true, 1)).toBe(1)
  })

  it('offers either growth that fits alone, and both together only when neither does', () => {
    const never = () => {
      throw new Error('not asked when one growth fits alone')
    }
    expect(fullSizeRoomOf(212, 64, never)).toEqual({ widen: 212, taller: 64 })
    expect(fullSizeRoomOf(undefined, 64, never)).toEqual({ taller: 64 })
    expect(fullSizeRoomOf(212, undefined, never)).toEqual({ widen: 212 })
    expect(fullSizeRoomOf(undefined, undefined, () => ({ widen: 300, taller: 40 }))).toEqual({
      widen: 300,
      taller: 40,
      both: true,
    })
    expect(fullSizeRoomOf(undefined, undefined, () => undefined)).toEqual({})
  })

  it('says the fix plainly, and when widening alone cannot do it', () => {
    expect(fullSizeAdvice({ widen: 212, taller: 64 })).toBe(
      'widen by 212 px or make 64 px taller to fit at full size',
    )
    expect(fullSizeAdvice({ widen: 212 })).toBe('widen by 212 px to fit at full size')
    expect(fullSizeAdvice({ taller: 64 })).toBe(
      'make 64 px taller to fit at full size; widening alone cannot fit it within the page',
    )
    expect(fullSizeAdvice({ widen: 300, taller: 40, both: true })).toBe(
      'widen by 300 px and make 40 px taller to fit at full size',
    )
    expect(fullSizeAdvice({})).toBe('cannot fit at full size within the page')
  })
})
