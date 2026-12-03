import { describe, expect, it } from 'vitest'
import { buildDeck } from '../core/model/deck'
import { renderSlide } from './slide'

const render = (text: string, index = 0) => {
  const slide = buildDeck(text).slides[index]
  if (!slide) throw new Error('no slide')
  return renderSlide(slide)
}

describe('renderSlide', () => {
  it('RND-001: a page is a section that knows where it starts in the deck', () => {
    const text = '[title: One]\n+++\n[title: Two]\n'
    const second = buildDeck(text).slides[1]
    expect(render(text, 1)).toMatch(
      new RegExp(`^<section class="slide"[^>]* data-slide-from="${second?.from}"`),
    )
  })

  it('RND-002: does not turn a javascript: link into a live link', () => {
    expect(render('[main: [x](javascript:alert(1))]')).not.toContain('href="javascript:')
  })

  it('RND-010: never draws notes', () => {
    expect(render('[title: A]\n"""\nsecret words\n"""\n')).not.toContain('secret words')
  })
})
