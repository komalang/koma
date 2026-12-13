import { describe, expect, it } from 'vitest'
import { faceOf, fillOf, opaque, shadowOf, weightOf } from './look'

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

describe('EXP-002: a fill as PowerPoint draws it, with its alpha when see-through', () => {
  it('keeps a see-through fill’s own colour and alpha rather than mixing it with the paper', () => {
    // As `.shape.tint` and `.shape.bar` draw the accent.
    expect(fillOf('rgba(45, 40, 127, 0.14)')).toEqual({ color: '2D287F', alpha: 0.14 })
    expect(fillOf('rgba(45, 40, 127, 0.08)')).toEqual({ color: '2D287F', alpha: 0.08 })
    expect(fillOf('rgb(45 40 127 / 0.5)')).toEqual({ color: '2D287F', alpha: 0.5 })
    expect(fillOf('rgb(45 40 127 / 25%)')).toEqual({ color: '2D287F', alpha: 0.25 })
    // As `color-mix(… transparent)` is computed.
    expect(fillOf('color(srgb 0.1765 0.1569 0.498 / 0.1)')).toEqual({ color: '2D287F', alpha: 0.1 })
  })
  it('gives an opaque fill no alpha, and a clear one no fill', () => {
    expect(fillOf('rgb(45, 40, 127)')).toEqual({ color: '2D287F' })
    expect(fillOf('rgba(45, 40, 127, 1)')).toEqual({ color: '2D287F' })
    expect(fillOf('rgba(0, 0, 0, 0)')).toBeUndefined()
    expect(fillOf('color(srgb 0 0 0 / 0)')).toBeUndefined()
  })
  it('counts only a fill that hides what is under it as opaque', () => {
    expect(opaque('rgb(45, 40, 127)')).toBe(true)
    expect(opaque('rgba(45, 40, 127, 0.14)')).toBe(false)
    expect(opaque('rgba(0, 0, 0, 0)')).toBe(false)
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
