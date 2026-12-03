import { describe, expect, it } from 'vitest'
import { fitPage, SLIDE_PAGE } from './page'

describe('fitPage', () => {
  it('RND-001: scales a 1920×1080 slide to fit, keeping its aspect ratio', () => {
    expect(fitPage({ width: 960, height: 540 }, SLIDE_PAGE)).toEqual({ scale: 0.5, x: 0, y: 0 })
  })

  it('RND-001: centres the slide when the area is taller than 16:9', () => {
    expect(fitPage({ width: 960, height: 740 }, SLIDE_PAGE)).toEqual({ scale: 0.5, x: 0, y: 100 })
  })

  it('RND-001: centres the slide when the area is wider than 16:9', () => {
    expect(fitPage({ width: 1160, height: 540 }, SLIDE_PAGE)).toEqual({ scale: 0.5, x: 100, y: 0 })
  })

  it('RND-001: leaves a margin around the slide when asked', () => {
    expect(fitPage({ width: 1000, height: 580 }, SLIDE_PAGE, 20)).toEqual({
      scale: 0.5,
      x: 20,
      y: 20,
    })
  })
})
