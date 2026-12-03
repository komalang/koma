import { describe, expect, it } from 'vitest'
import { readCrop, writeCrop } from './crop'

describe('LANG-004: a figure’s crop, as CSS inset() writes it', () => {
  it('reads one to four shares, shortened as inset() is', () => {
    expect(readCrop('10%')).toEqual({ top: 0.1, right: 0.1, bottom: 0.1, left: 0.1 })
    expect(readCrop('10% 20%')).toEqual({ top: 0.1, right: 0.2, bottom: 0.1, left: 0.2 })
    expect(readCrop('10% 20% 30%')).toEqual({ top: 0.1, right: 0.2, bottom: 0.3, left: 0.2 })
    expect(readCrop('10% 0 5% 20%')).toEqual({ top: 0.1, right: 0, bottom: 0.05, left: 0.2 })
  })

  it('takes nothing that is not a share, or that leaves nothing', () => {
    for (const bad of ['', '10px', '10', '-5%', '10% 10% 10% 10% 10%', '60% 0 40%', 'auto'])
      expect(readCrop(bad), bad).toBeUndefined()
  })

  it('writes all four sides back, as shares of 100', () => {
    expect(writeCrop({ top: 0.1, right: 0, bottom: 0.0512, left: 1 / 3 })).toBe(
      '10% 0 5.12% 33.33%',
    )
  })
})
