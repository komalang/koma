import { describe, expect, it } from 'vitest'
import { pxToEmu, pxToInches } from './units'

describe('units', () => {
  it('EXP-002: a logical pixel is 1/96 inch, 9525 EMU', () => {
    expect(pxToEmu(1)).toBe(9525)
    expect(pxToEmu(1920)).toBe(18_288_000)
    expect(pxToInches(1920)).toBe(20)
    expect(pxToInches(1080)).toBe(11.25)
  })
})
