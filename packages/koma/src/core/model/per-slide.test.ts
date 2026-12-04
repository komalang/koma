import { describe, expect, it } from 'vitest'
import { walk } from '../lang/tree'
import { buildDeck, type SlideContent } from './deck'
import { perSlide } from './per-slide'

let reads = 0
const headings = ({ root }: SlideContent) => {
  reads++
  const found: { from: number; to: number }[] = []
  walk(root, (n) => {
    if (n.head === 'h' && n.at) found.push({ from: n.at.from, to: n.at.to })
    return undefined
  })
  return found
}

describe('perSlide', () => {
  it('RND-014: reads again only the slides whose text changed', () => {
    const before = buildDeck('# A\n\n---\n\n# B\n\n---\n\n# C')
    perSlide(before, headings)
    reads = 0
    const after = buildDeck('# A\n\n---\n\n# B, changed\n\n---\n\n# C', before)
    perSlide(after, headings)
    expect(reads).toBe(1)
  })
})
