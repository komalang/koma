import { describe, expect, it } from 'vitest'
import {
  drawnTextFontWeight,
  numericFontWeight,
  officeTextFontName,
  TEXT_FONT_WEIGHTS,
  textFontWeightRange,
} from './text-font-roles'

describe('THM-015: the weights of the bundled text fonts', () => {
  it('sans has Regular, Medium and Bold; serif and mono Regular and Bold', () => {
    expect(TEXT_FONT_WEIGHTS).toEqual({
      sans: [400, 500, 700],
      serif: [400, 700],
      mono: [400, 700],
    })
    expect(textFontWeightRange('sans', 500)).toEqual([500, 600])
    expect(textFontWeightRange('serif', 700)).toEqual([700, 700])
  })

  it.each([
    ['sans', 100, 400],
    ['sans', 400, 400],
    ['sans', 450, 500],
    ['sans', 500, 500],
    ['sans', 600, 500],
    ['sans', 650, 700],
    ['sans', 800, 700],
    ['serif', 300, 400],
    ['serif', 500, 400],
    ['serif', 550, 700],
    ['serif', 600, 700],
    ['mono', 600, 700],
    ['mono', 900, 700],
  ] as const)(
    '%s at %i is drawn in its %i face, by CSS font matching',
    (role, requested, drawn) => {
      expect(drawnTextFontWeight(role, requested)).toBe(drawn)
    },
  )

  it('reads CSS weights as numbers', () => {
    expect(numericFontWeight('normal')).toBe(400)
    expect(numericFontWeight('bold')).toBe(700)
    expect(numericFontWeight(' 600 ')).toBe(600)
    expect(numericFontWeight('bolder')).toBeUndefined()
    expect(numericFontWeight('')).toBeUndefined()
    expect(numericFontWeight('0')).toBeUndefined()
  })

  it('names Medium as PowerPoint knows it; Regular and Bold keep the family', () => {
    expect(officeTextFontName('sans', 500)).toBe('Noto Sans CJK JP Medium')
    expect(officeTextFontName('sans', 700)).toBe('Noto Sans CJK JP')
    expect(officeTextFontName('serif', 400)).toBe('Noto Serif CJK JP')
  })
})
