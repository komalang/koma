import { describe, expect, it } from 'vitest'
import { buildDeck } from './deck'
import { lineStartAt, slideAt } from './position'

const text = '---\ntitle: T\n---\n# One\n\n---\n# Two\n---\nlayout: x\n---\n# Three\n'
const deck = buildDeck(text)
const at = (part: string) => slideAt(deck, text.indexOf(part))

describe('which slide a position is in', () => {
  it('SRC-006: the deck frontmatter shows the first slide', () => {
    expect(at('title')).toBe(0)
    expect(slideAt(deck, 0)).toBe(0)
  })
})

describe('where a line starts', () => {
  it('GIT-002: counts lines from 1 and keeps a line outside the text within it', () => {
    const lines = 'first\nsecond\nthird'
    expect(lineStartAt(lines, 1)).toBe(0)
    expect(lineStartAt(lines, 2)).toBe(6)
    expect(lineStartAt(lines, 3)).toBe(13)
    expect(lineStartAt(lines, 9)).toBe(13)
    expect(lineStartAt(lines, 0)).toBe(0)
    expect(lineStartAt('', 4)).toBe(0)
  })
})
