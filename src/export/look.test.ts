import { describe, expect, it } from 'vitest'
import { faceOf, shadowOf, weightOf } from './look'

describe('EXP-002: PowerPoint font names', () => {
  it('keeps the system face when Hiragino Sans is only its Japanese fallback', () => {
    expect(faceOf('system-ui, "Hiragino Sans", sans-serif')).toBe('Helvetica Neue')
  })
  it('preserves explicitly chosen fonts and their priority', () => {
    expect(faceOf('"Hiragino Sans", system-ui, sans-serif')).toBe('Hiragino Sans')
    expect(faceOf('Georgia, "Hiragino Sans", serif')).toBe('Georgia')
    expect(faceOf('system-ui, "Hiragino Sans", "Noto Sans JP", sans-serif')).toBe('Noto Sans JP')
    expect(faceOf('serif')).toBe('Georgia')
    expect(faceOf('monospace')).toBeUndefined()
  })
})

describe('EXP-002, THM-008: a box shadow as PowerPoint draws it', () => {
  it('reads one outer shadow: its colour, opacity, blur, and how far and which way it falls', () => {
    expect(shadowOf('rgba(15, 23, 42, 0.14) 0px 4px 16px 0px')).toEqual({
      color: '0F172A',
      opacity: 0.14,
      blur: 16,
      offset: 4,
      angle: 90,
    })
    const askew = shadowOf('rgb(0, 0, 0) -3px -3px 2px')
    expect(askew?.opacity).toBe(1)
    expect(askew?.offset).toBeCloseTo(Math.hypot(3, 3))
    expect(askew?.angle).toBeCloseTo(225)
  })
  it('gives none for what one shape shadow cannot hold exactly', () => {
    for (const css of [
      'none',
      'rgba(0, 0, 0, 0.1) 0px 1px 2px 0px, rgba(0, 0, 0, 0.1) 0px 4px 16px 0px',
      'rgba(0, 0, 0, 0.1) 0px 4px 16px 0px inset',
      'rgba(0, 0, 0, 0.1) 0px 4px 16px 2px',
      'rgba(0, 0, 0, 0.1) 0px 4px 0px 0px',
      'rgba(0, 0, 0, 0.25) 0px 0px 4px 0px',
      'rgba(0, 0, 0, 0) 0px 4px 16px 0px',
    ])
      expect(shadowOf(css)).toBeUndefined()
  })
})

describe('THM-015: the weight PowerPoint is given', () => {
  it('names Medium for sans text drawn in Medium, and keeps Bold bold', () => {
    const sans = '"Noto Sans CJK JP", sans-serif'
    expect(weightOf(sans, '400')).toEqual({ bold: false })
    expect(weightOf(sans, '500')).toEqual({ bold: false, face: 'Noto Sans CJK JP Medium' })
    expect(weightOf(sans, '600')).toEqual({ bold: false, face: 'Noto Sans CJK JP Medium' })
    expect(weightOf(sans, '700')).toEqual({ bold: true })
  })

  it('draws a weight serif and mono have no face for in the nearest, and leaves other fonts alone', () => {
    expect(weightOf('"Noto Serif CJK JP", serif', '600')).toEqual({ bold: true })
    expect(weightOf('"Noto Serif CJK JP", serif', '500')).toEqual({ bold: false })
    expect(weightOf('"Noto Sans Mono CJK JP", monospace', '600')).toEqual({ bold: true })
    expect(weightOf('Georgia, serif', '500')).toEqual({ bold: false })
    expect(weightOf('Georgia, serif', '600')).toEqual({ bold: true })
  })
})
