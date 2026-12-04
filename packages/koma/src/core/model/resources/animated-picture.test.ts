import { describe, expect, it } from 'vitest'
import {
  ANIMATED_GIF,
  ANIMATED_PNG,
  ANIMATED_WEBP,
  bytesOf,
  STILL_GIF,
  STILL_PNG,
  STILL_WEBP,
} from '../../../../../../tests/fixtures/animated-pictures'
import { animatedPicture } from './animated-picture'

describe('LANG-034: an animated picture is read from its bytes', () => {
  it('LANG-034: a GIF of two frames, an APNG and an animated WebP are animations', () => {
    expect(animatedPicture(bytesOf(ANIMATED_GIF))).toBe('gif')
    expect(animatedPicture(bytesOf(ANIMATED_PNG))).toBe('apng')
    expect(animatedPicture(bytesOf(ANIMATED_WEBP))).toBe('webp')
  })

  it('LANG-034: a GIF of one frame, a plain PNG and a still WebP are stills', () => {
    expect(animatedPicture(bytesOf(STILL_GIF))).toBeUndefined()
    expect(animatedPicture(bytesOf(STILL_PNG))).toBeUndefined()
    expect(animatedPicture(bytesOf(STILL_WEBP))).toBeUndefined()
  })

  it('LANG-034: other files, cut-off files and nothing are not animations', () => {
    expect(animatedPicture(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBeUndefined()
    expect(animatedPicture(new TextEncoder().encode('<svg></svg>'))).toBeUndefined()
    expect(animatedPicture(new Uint8Array())).toBeUndefined()
    expect(animatedPicture(bytesOf(ANIMATED_GIF).subarray(0, 40))).toBeUndefined()
    expect(animatedPicture(bytesOf(ANIMATED_PNG).subarray(0, 20))).toBeUndefined()
  })
})
