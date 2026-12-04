import { describe, expect, it } from 'vitest'
import { longMarker } from './long-marker'
import { writtenPaddingStart } from './page'

describe('LANG-028: a long marker', () => {
  it('is one whose column is wider than a quarter of the inner width', () => {
    expect(longMarker(100, 400)).toBe(false)
    expect(longMarker(101, 400)).toBe(true)
    expect(longMarker(40, 800)).toBe(false)
    expect(longMarker(10, 0)).toBe(false)
  })
})

describe('LANG-028: the start padding a callout writes', () => {
  it('is the left value of its padding, from one to four values, the last padding winning', () => {
    expect(writtenPaddingStart('')).toBeUndefined()
    expect(writtenPaddingStart('color:red')).toBeUndefined()
    expect(writtenPaddingStart('padding:0')).toBe('0')
    expect(writtenPaddingStart('padding:12px 20px')).toBe('20px')
    expect(writtenPaddingStart('padding:1px 2px 3px')).toBe('2px')
    expect(writtenPaddingStart('padding:1px 2px 3px 4px')).toBe('4px')
    expect(writtenPaddingStart('padding:calc(1em + 2px) 8px')).toBe('8px')
    expect(writtenPaddingStart('padding:10px;padding:3px')).toBe('3px')
  })
})

describe('LANG-028, LANG-004: a callout’s start padding written on its own side', () => {
  it('is its padding-left, or the padding written after it', () => {
    expect(writtenPaddingStart('padding-left:24px')).toBe('24px')
    expect(writtenPaddingStart('padding-top:24px')).toBeUndefined()
    expect(writtenPaddingStart('padding:8px;padding-left:24px')).toBe('24px')
    expect(writtenPaddingStart('padding-left:24px;padding:8px')).toBe('8px')
  })
})
