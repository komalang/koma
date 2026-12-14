import { describe, expect, it } from 'vitest'
import { buildDeck } from './deck'
import { findMath as findInDeck } from './math'

const findMath = (text: string) => findInDeck(buildDeck(text))

describe('findMath', () => {
  it('LANG-004: finds math inside a box', () => {
    const text = ':::box{x=1 y=2 w=3}\n$a$ and $b$\n:::\n'
    expect(findMath(text).map((m) => text.slice(m.from, m.to))).toEqual(['$a$', '$b$'])
  })

  it('LANG-002: ignores the deck frontmatter', () => {
    const text = '---\ntitle: $not math$\n---\n\n$y$'
    expect(findMath(text).map((m) => m.tex)).toEqual(['y'])
  })
})
