// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ANIMATED_GIF,
  ANIMATED_PNG,
  bytesOf,
  STILL_GIF,
  STILL_PNG,
} from '../../../../../tests/fixtures/animated-pictures'
import { firstFrame, forgetPictures, holdPictures, pictureKind } from './still-pictures'

/** What the stubbed canvas was asked to draw, and the PNG it gives back. */
const drawn: { width: number; height: number }[] = []
let pngType = 'image/png'
const revoked = new Set<string>()
/** Object URLs stay unique across tests, as a page's do. */
let made = 0

beforeEach(() => {
  forgetPictures()
  drawn.length = 0
  pngType = 'image/png'
  vi.stubGlobal('createImageBitmap', async () => ({ width: 8, height: 8, close() {} }))
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      constructor(
        public width: number,
        public height: number,
      ) {
        drawn.push({ width, height })
      }
      getContext() {
        return { drawImage() {} }
      }
      async convertToBlob() {
        return new Blob([bytesOf(STILL_PNG)], { type: pngType })
      }
    },
  )
  revoked.clear()
  URL.createObjectURL = () => `blob:still-${++made}`
  URL.revokeObjectURL = (url: string) => {
    revoked.add(url)
  }
})
afterEach(() => vi.unstubAllGlobals())

const base64Url = (type: string, base64: string) => `data:${type};base64,${base64}`
/** A data URL written with percent escapes rather than base64. */
const percentUrl = (type: string, bytes: Uint8Array) =>
  `data:${type},${[...bytes].map((byte) => `%${byte.toString(16).padStart(2, '0')}`).join('')}`

describe('LANG-034: which pictures move', () => {
  it('LANG-034: a percent-escaped data URL is read as its bytes', async () => {
    expect(await pictureKind(percentUrl('image/gif', bytesOf(ANIMATED_GIF)))).toBe('gif')
    expect(await pictureKind(percentUrl('image/gif', bytesOf(STILL_GIF)))).toBeUndefined()
  })

  it('LANG-034: a data URL is decoded once, still or not, and a PNG only as far as its head', async () => {
    const atob = vi.spyOn(globalThis, 'atob')
    // A still PNG with a large tail: only its head is read.
    const tail = 'A'.repeat(4 * 1024 * 1024)
    const still = base64Url('image/png', `${STILL_PNG.replace(/=+$/, '')}${tail}`)
    expect(await pictureKind(still)).toBeUndefined()
    const read = atob.mock.calls.reduce((sum, [text]) => sum + String(text).length, 0)
    expect(read).toBeLessThan(200 * 1024)
    atob.mockClear()
    expect(await pictureKind(still)).toBeUndefined()
    expect(atob).not.toHaveBeenCalled()
    expect(await pictureKind(base64Url('image/png', ANIMATED_PNG))).toBe('apng')
  })

  it('LANG-034: a GIF is read only as far as its second frame', async () => {
    const atob = vi.spyOn(globalThis, 'atob')
    const gif = bytesOf(ANIMATED_GIF)
    // Junk after the trailer, as a large file would have frames.
    const big = new Uint8Array(gif.length + 8 * 1024 * 1024)
    big.set(gif)
    const base64 = btoa(Array.from(big, (byte) => String.fromCharCode(byte)).join(''))
    atob.mockClear()
    expect(await pictureKind(base64Url('image/gif', base64))).toBe('gif')
    const read = atob.mock.calls.reduce((sum, [text]) => sum + String(text).length, 0)
    expect(read).toBeLessThan(200 * 1024)
  })

  it('LANG-034: the pictures looked at are kept only so many at once', async () => {
    const atob = vi.spyOn(globalThis, 'atob')
    const first = base64Url('image/png', STILL_PNG)
    await pictureKind(first)
    for (let n = 0; n < 300; n++)
      await pictureKind(base64Url('image/png', `${STILL_PNG}${'A'.repeat(4 * (n + 1))}`))
    atob.mockClear()
    await pictureKind(first)
    expect(atob).toHaveBeenCalled()
  })
})

describe('LANG-034: the first frame', () => {
  it('LANG-034: a frame is drawn at most 2048 px on its longer side', async () => {
    vi.stubGlobal('createImageBitmap', async () => ({ width: 6000, height: 1500, close() {} }))
    expect(await firstFrame(base64Url('image/gif', ANIMATED_GIF))).toMatch(/^blob:/)
    expect(drawn).toEqual([{ width: 2048, height: 512 }])
  })

  it('LANG-034: a canvas that gives back no PNG gives no frame, not a broken picture', async () => {
    pngType = ''
    expect(await firstFrame(base64Url('image/gif', ANIMATED_GIF))).toBeUndefined()
  })

  it('LANG-034: letting pictures play while a hold is still working leaves them playing', async () => {
    const root = document.createElement('div')
    const src = base64Url('image/gif', ANIMATED_GIF)
    root.innerHTML = `<img src="${src}">`
    const img = root.querySelector('img') as HTMLImageElement
    img.decode = async () => {}
    const holding = holdPictures(root, true)
    await holdPictures(root, false)
    await holding
    expect(img.getAttribute('src')).toBe(src)
    await holdPictures(root, true)
    expect(img.getAttribute('src')).toMatch(/^blob:still-/)
  })
})

describe('LANG-034: frames in use stay whole', () => {
  /** A root of `count` pictures: an animated one first, then stills that differ. */
  const pictures = (count: number) => {
    const root = document.createElement('div')
    const animated = base64Url('image/gif', ANIMATED_GIF)
    const stills = Array.from({ length: count - 1 }, (_, n) =>
      base64Url('image/png', `${STILL_PNG}${'A'.repeat(4 * (n + 1))}`),
    )
    root.innerHTML = [animated, ...stills].map((src) => `<img src="${src}">`).join('')
    for (const img of root.querySelectorAll('img')) img.decode = async () => {}
    return root
  }

  it('LANG-034: holding many pictures at once keeps the animated one’s frame, unrevoked', async () => {
    const root = pictures(300)
    await holdPictures(root, true)
    const first = root.querySelector('img')?.getAttribute('src') ?? ''
    expect(first).toMatch(/^blob:still-/)
    expect(revoked.has(first)).toBe(false)
  })

  it('LANG-034: a held frame stays valid however many pictures are looked at after', async () => {
    const root = pictures(1)
    await holdPictures(root, true)
    const first = root.querySelector('img')?.getAttribute('src') ?? ''
    for (let n = 0; n < 300; n++)
      await pictureKind(
        base64Url('image/gif', `${ANIMATED_GIF.replace(/=+$/, '')}${'A'.repeat(4 * (n + 1))}`),
      )
    expect(revoked.has(first)).toBe(false)
    // Let go of, and with nothing else showing it, it may be revoked when the deck is forgotten.
    await holdPictures(root, false)
    forgetPictures()
    await Promise.resolve()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(revoked.has(first)).toBe(true)
  })

  it('LANG-034: two data URLs of one length that differ only inside are two pictures', async () => {
    const gif = bytesOf(ANIMATED_GIF)
    // The fixture: header and colours, the loop, frame one, frame two, trailer.
    const second = gif.lastIndexOf(0x21, gif.length - 2 - 60)
    /** A comment block of `size` bytes, to move frame two into the middle of the file. */
    const comment = (size: number) => {
      const out = [0x21, 0xfe]
      for (let left = size; left > 0; left -= 255) {
        const n = Math.min(255, left)
        out.push(n, ...new Array(n).fill(0x20))
      }
      out.push(0)
      return out
    }
    const a = Uint8Array.from([
      ...gif.subarray(0, second),
      ...comment(150_000),
      ...gif.subarray(second, gif.length - 1),
      ...comment(150_000),
      0x3b,
    ])
    // The same file with frame two's descriptor made the trailer: one frame, a still.
    const b = a.slice()
    const descriptor = a.indexOf(0x2c, second + 150_000)
    b[descriptor] = 0x3b
    const url = (bytes: Uint8Array) =>
      base64Url('image/gif', btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join('')))
    expect(url(a).length).toBe(url(b).length)
    expect(await pictureKind(url(a))).toBe('gif')
    expect(await pictureKind(url(b))).toBeUndefined()
  })
})
