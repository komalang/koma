import { describe, expect, test } from 'vitest'
import { readBundledCss } from './read-css.test-util'

const slideCss = readBundledCss(new URL('./slide.css', import.meta.url))

describe('INS-001, LANG-023: free-placed and aligned [box:] trailing margin reset', () => {
  test('slide.css zeroes margin-block-end on the last child of free-placed and aligned boxes', () => {
    expect(slideCss).toContain('.box.koma[data-tag="box"]:not([data-slot])')
    expect(slideCss).toContain('.koma[data-tag="box"][data-free]')
    expect(slideCss).toContain('.koma[data-tag="box"][style*="align-content"]')
    expect(slideCss).toContain('> [data-in-slot-editor]:last-child')
  })
})
