import { describe, expect, it } from 'vitest'
import { buildDeck } from '../core/model/deck'
import { codeLanguages, highlightLines } from './code/highlight'
import { renderSlide } from './slide'

const page = (text: string) => {
  const slide = buildDeck(text).slides[0]
  if (!slide) throw new Error('no page')
  return { slide, html: renderSlide(slide) }
}

describe('drawing komas of Koma text', () => {
  it('FMT-008, RND-008: places a koma in logical px from the top left, turned about its centre', () => {
    const { html } = page('[box #turned x=100px y=200px w=300px h=80px rotate=15: Turned]\n')
    const style = /id="turned"[^>]*style="([^"]*)"/.exec(html)?.[1] ?? ''
    expect(style).toContain('left:100px')
    expect(style).toContain('top:200px')
    expect(style).toContain('width:300px')
    expect(style).toContain('transform:rotate(15deg)')
  })

  it('RND-009: komas written later are drawn over those written before them', () => {
    const { html } = page(
      '[box #under x=100px y=100px w=300px: Under]\n[box #over x=150px y=150px w=300px: Over]\n',
    )
    expect(html.indexOf('id="under"')).toBeGreaterThan(-1)
    expect(html.indexOf('id="under"')).toBeLessThan(html.indexOf('id="over"'))
  })

  it('RND-011: each drawn koma carries the range of its own text in the page', () => {
    const text = '[title: Spin]\n[box #b x=100px y=100px w=300px: Body text]\n'
    const { slide, html } = page(text)
    const from = Number(/id="b"[^>]*data-from="(\d+)"/.exec(html)?.[1])
    const to = Number(/id="b"[^>]*data-to="(\d+)"/.exec(html)?.[1])
    expect(slide.content.text.slice(from, to)).toBe('[box #b x=100px y=100px w=300px: Body text]')
  })

  it('RND-005: lists the code languages a deck needs, and leaves an unknown one uncoloured', () => {
    const deck = buildDeck('[main:\n  ```python\n  print(1)\n  ```\n]\n')
    expect(codeLanguages(deck)).toEqual(['python'])
    expect(highlightLines('x = 1', 'no-such-language')).toBeNull()
  })
})

describe('reading Koma text settings', () => {
  it('PAGE-007: a size that cannot be read shows 16:9 and is reported', () => {
    const deck = buildDeck('===\nsize: huge\n===\n\n[title: A]\n')
    expect([deck.page.width, deck.page.height]).toEqual([1920, 1080])
    expect(deck.findings.some((finding) => finding.code === 'bad-size')).toBe(true)
  })
})
