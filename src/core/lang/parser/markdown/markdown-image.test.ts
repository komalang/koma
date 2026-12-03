import { describe, expect, it } from 'vitest'
import { text } from '../../tree'
import { type InlineSpan, parseBlocks } from './markdown'

describe('image filename escapes', () => {
  it('LANG-011, LANG-018: decodes label brackets and backslashes while retaining unknown escapes and raw ranges', () => {
    const alt = String.raw`a\[b\]\\tail\q`
    const url = 'assets/a%28b%29.pdf#page=2'
    const source = `![${alt}](${url})`
    const spans: InlineSpan[] = []
    const [image] = parseBlocks([source], [20], spans)
    if (!image) throw new Error('Missing image')
    expect(image.head).toBe('img')
    expect(text(image, 'alt')).toBe(String.raw`a[b]\tail\q`)
    expect(text(image, 'src')).toBe(url)
    expect(image.at).toEqual({ from: 20, to: 20 + source.length })
    expect(spans.map((span) => [span.kind, source.slice(span.from - 20, span.to - 20)])).toEqual([
      ['mark', '!['],
      ['image', alt],
      ['mark', ']('],
      ['url', url],
      ['mark', ')'],
    ])
  })
})
