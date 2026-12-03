import { describe, expect, it } from 'vitest'
import {
  downscaledName,
  downscaledSize,
  downscaledType,
  hasTransparency,
  isLargePicture,
  largePictures,
  megabytes,
  orientedSize,
  readPictureHeader,
} from './large-picture'
import {
  jpegHeader,
  pngHeader,
  webpHeader,
  webpLosslessHeader,
  webpLossyHeader,
} from './large-picture.test-util'

describe('AST-013: large pictures', () => {
  it('AST-013: a picture is large past 3840 px on its longest side or past 2 MB', () => {
    expect(isLargePicture(3840, 2160, 2_000_000)).toBe(false)
    expect(isLargePicture(3841, 100, 1000)).toBe(true)
    expect(isLargePicture(100, 3841, 1000)).toBe(true)
    expect(isLargePicture(1000, 800, 2_000_001)).toBe(true)
  })

  it('AST-013: the longest side becomes 3840 px with the ratio kept, and a small one stays', () => {
    expect(downscaledSize(6000, 4000)).toEqual({ width: 3840, height: 2560 })
    expect(downscaledSize(4000, 6000)).toEqual({ width: 2560, height: 3840 })
    expect(downscaledSize(5120, 2880)).toEqual({ width: 3840, height: 2160 })
    expect(downscaledSize(10000, 3)).toEqual({ width: 3840, height: 1 })
    expect(downscaledSize(2000, 1000)).toEqual({ width: 2000, height: 1000 })
  })

  it('AST-013: PNG stays PNG, JPEG stays JPEG, WebP becomes PNG with transparency and JPEG without', () => {
    expect(downscaledType('image/png', false)).toBe('image/png')
    expect(downscaledType('image/png', true)).toBe('image/png')
    expect(downscaledType('image/jpeg', false)).toBe('image/jpeg')
    expect(downscaledType('image/webp', true)).toBe('image/png')
    expect(downscaledType('image/webp', false)).toBe('image/jpeg')
    expect(downscaledName('photo.webp', 'image/jpeg')).toBe('photo.jpg')
    expect(downscaledName('logo.webp', 'image/png')).toBe('logo.png')
    expect(downscaledName('photo.JPEG', 'image/jpeg')).toBe('photo.JPEG')
    expect(downscaledName('shot.png', 'image/png')).toBe('shot.png')
    expect(hasTransparency([0, 0, 0, 255, 9, 9, 9, 255])).toBe(false)
    expect(hasTransparency([0, 0, 0, 255, 9, 9, 9, 254])).toBe(true)
  })

  it('AST-013: the header gives the kind, the size and whether it moves', () => {
    expect(readPictureHeader(pngHeader(6000, 4000))).toMatchObject({
      type: 'image/png',
      width: 6000,
      height: 4000,
      animated: false,
    })
    expect(readPictureHeader(pngHeader(6000, 4000, true))?.animated).toBe(true)
    expect(readPictureHeader(jpegHeader(4032, 3024))).toMatchObject({
      type: 'image/jpeg',
      width: 4032,
      height: 3024,
      gps: false,
    })
    expect(readPictureHeader(webpHeader(5000, 300, { alpha: true }))).toMatchObject({
      type: 'image/webp',
      width: 5000,
      height: 300,
      animated: false,
    })
    expect(readPictureHeader(webpHeader(5000, 300, { animated: true }))?.animated).toBe(true)
    expect(readPictureHeader(webpLosslessHeader(4100, 20))).toMatchObject({
      width: 4100,
      height: 20,
    })
    expect(readPictureHeader(webpLossyHeader(3000, 7))).toMatchObject({ width: 3000, height: 7 })
    expect(readPictureHeader(new TextEncoder().encode('<svg xmlns="x"/>'))).toBeUndefined()
    expect(readPictureHeader(new TextEncoder().encode('GIF89a'))).toBeUndefined()
  })

  it('AST-013: the EXIF orientation and GPS are read, and a quarter turn swaps the sides', () => {
    const turned = readPictureHeader(jpegHeader(4000, 100, { orientation: 6, gps: true }))
    expect(turned).toMatchObject({ width: 4000, height: 100, orientation: 6, gps: true })
    expect(orientedSize(4000, 100, turned?.orientation)).toEqual({ width: 100, height: 4000 })
    expect(orientedSize(4000, 100, 3)).toEqual({ width: 4000, height: 100 })
    expect(readPictureHeader(jpegHeader(10, 10, { orientation: 1 }))?.gps).toBe(false)
  })

  it('AST-013: sizes are said in MB', () => {
    expect(megabytes(12_000_000)).toBe('12')
    expect(megabytes(1_840_000)).toBe('1.8')
    expect(megabytes(2_000_000)).toBe('2')
    expect(megabytes(9_960_000)).toBe('10')
    expect(megabytes(40_000)).toBe('0.04')
  })

  it('AST-013: check --layout finds each large picture the deck shows once, by its first line', () => {
    const source =
      '[title: Pictures]\n[main:\n  ![](figs/big%20one.png)\n\n  [figure src="figs/small.jpg":]\n  ![](figs/big%20one.png)\n  ![](https://example.com/x.png)\n  ![](../outside.png)\n  ![](figs/heavy.jpg)\n  ![](figs/moving.png)\n]\n'
    const files: Record<string, Uint8Array> = {
      'figs/big one.png': pngHeader(6000, 4000),
      'figs/small.jpg': jpegHeader(800, 600),
      'figs/heavy.jpg': new Uint8Array(2_100_000),
      'figs/moving.png': pngHeader(8000, 100, true),
    }
    const heavy = jpegHeader(3000, 1000, { orientation: 8 })
    files['figs/heavy.jpg']?.set(heavy)
    const read: string[] = []
    const found = largePictures(source, (path) => {
      read.push(path)
      return files[path]
    })
    expect(found).toEqual([
      {
        line: 3,
        path: 'figs/big one.png',
        width: 6000,
        height: 4000,
        bytes: pngHeader(1, 1).length,
      },
      { line: 9, path: 'figs/heavy.jpg', width: 1000, height: 3000, bytes: 2_100_000 },
    ])
    expect(read).not.toContain('../outside.png')
    expect(read.some((path) => path.startsWith('https:'))).toBe(false)
  })
})
