import { describe, expect, it } from 'vitest'
import { buildDeck } from '../core/model/deck'
import { folderPath } from './html'
import { renderSlide } from './slide'

const images = new Map([['figs/wave.svg', 'blob:https://example.com/1234']])

const render = (markdown: string) => {
  const slide = buildDeck(markdown).slides[0]
  if (!slide) throw new Error('no slide')
  return renderSlide(slide, { base: 'https://example.com/decks/talk.md', images })
}

describe('images from an opened folder', () => {
  it('RND-002: a blob URL written in the deck itself is still refused', () => {
    expect(render('![x](blob:https://example.com/1234)')).not.toContain('<img')
  })

  it('RND-006: reads a folder path only for plain relative paths inside the folder', () => {
    expect(folderPath('figs/wave.svg')).toBe('figs/wave.svg')
    expect(folderPath('./figs/../figs/wave.svg')).toBe('figs/wave.svg')
    expect(folderPath('figs/a%20b.png')).toBe('figs/a b.png')
    expect(folderPath('../outside.png')).toBeUndefined()
    expect(folderPath('/abs.png')).toBeUndefined()
    expect(folderPath('https://example.com/x.png')).toBeUndefined()
  })
})

it('RND-006: owned document resources never fall back to the example URL or external addresses', () => {
  const owned = Object.assign(new Map(images), { localOnly: true })
  for (const path of ['figs/missing.png', 'https://outside.invalid/plot.png']) {
    const slide = buildDeck(`![plot](${path})`).slides[0]
    if (!slide) throw new Error('Missing slide')
    expect(
      renderSlide(slide, { base: 'https://example.com/examples/deck.md', images: owned }),
    ).not.toContain('<img')
  }
})
