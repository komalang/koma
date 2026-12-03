import { describe, expect, it } from 'vitest'
import { buildDeck } from './deck'
import { editSpan } from './edit'

const text =
  '# Title\n\nA paragraph.\n\n:::box{x=10 y=20 w=300}\nInside the box.\n:::\n\n:::box{x=1 y=2 w=3}\n:::\n'
const content = buildDeck(text).slides[0]?.content
if (!content) throw new Error('no slide')

describe('what a double click edits', () => {
  it('BOX-001: a place that is neither gives nothing', () => {
    expect(editSpan(content, text.length + 10)).toBeUndefined()
  })
})
