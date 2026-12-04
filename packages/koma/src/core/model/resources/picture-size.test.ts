import { describe, expect, it } from 'vitest'
import { greyPng } from '../../../../../../tests/fixtures/png'
import { pictureSize, STAND_IN, standInUrl } from './picture-size'

const svg = (root: string) =>
  new TextEncoder().encode(`<?xml version="1.0"?>\n${root}<rect/></svg>`)

describe('GH-004: the size of a picture still arriving, from its first bytes', () => {
  it('reads a PNG from its first 24 bytes, and waits for more before that', () => {
    const png = greyPng(1400, 1623)
    expect(pictureSize('figures/a.png', png.subarray(0, 16))).toBeUndefined()
    expect(pictureSize('figures/a.png', png.subarray(0, 24))).toEqual({
      width: '1400',
      height: '1623',
    })
  })

  it('reads a GIF', () => {
    const gif = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x40, 0x01, 0xf0, 0x00])
    expect(pictureSize('a.gif', gif)).toEqual({ width: '320', height: '240' })
  })

  it("keeps an SVG root's width, height and view box as written, and nothing unsafe", () => {
    expect(
      pictureSize(
        'c.svg',
        svg(
          '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180">',
        ),
      ),
    ).toEqual({
      width: '320',
      height: '180',
      viewBox: '0 0 320 180',
    })
    expect(pictureSize('c.svg', svg(`<svg viewBox='0 0 4 3' width="50%">`))).toEqual({
      width: '50%',
      viewBox: '0 0 4 3',
    })
    expect(pictureSize('c.svg', svg('<svg width="1&quot;onload" height="x">'))).toEqual({})
    // The root tag not yet complete: nothing can be told yet.
    const cut = new TextEncoder().encode('<svg width="3')
    expect(pictureSize('c.svg', cut)).toBeUndefined()
    expect(pictureSize('c.svg', cut)).toBeUndefined()
  })

  it('skips comments before the SVG root, and tells nothing when the root is beyond its head', () => {
    const commented = new TextEncoder().encode(
      '<!-- an old <svg width="1" height="1"> here --><svg width="320" height="180">',
    )
    expect(pictureSize('c.svg', commented)).toEqual({ width: '320', height: '180' })
    const far = new TextEncoder().encode(`<!--${'x'.repeat(5000)}--><svg width="3" height="4">`)
    expect(pictureSize('c.svg', far)).toBeUndefined()
  })

  it('has none for a PDF figure, which is drawn otherwise', () => {
    expect(pictureSize('f.pdf', new TextEncoder().encode('%PDF-1.7\n'))).toBeUndefined()
  })

  it('draws a stand-in as an empty SVG of the same intrinsic size', () => {
    const url = standInUrl({ width: '320', height: '180', viewBox: '0 0 320 180' })
    expect(url.startsWith(STAND_IN)).toBe(true)
    expect(decodeURIComponent(url.slice(STAND_IN.length))).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180"/>',
    )
  })
})
