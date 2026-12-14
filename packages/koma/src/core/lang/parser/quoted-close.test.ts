import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { analyzeSource } from '../parser'
import { scanLines } from './lines'

const kinds = (text: string) =>
  scanLines(text).lines.map((line) =>
    line.kind === 'text' && line.finding ? `text:${line.finding}` : line.kind,
  )

describe('LANG-004: a ] inside a quoted attribute is data, never a closer', () => {
  it('a one-line element with a quoted ] does not close an element opened above it', () => {
    for (const opener of ['[w', '[w:', '[box:']) {
      const text = `${opener}\n[g t="]":]`
      expect(kinds(text)).toEqual(['text:unclosed-element', 'one'])
      expect(() => analyzeSource(text).tree).not.toThrow()
    }
  })

  it('reads the same with the quoted ] as with a plain value, across a fence', () => {
    expect(kinds('[w\n```\n```\n[g t="]":]')).toEqual(kinds('[w\n```\n```\n[g t=a:]'))
  })

  it('a ] closing an outer element after a one-line element still closes it', () => {
    expect(kinds('[box:\n[g t="]":]\n]')).toEqual(['open', 'one', 'close'])
  })
})

/** Lines a deck is made of, with brackets in quotes, fences, notes and settings. */
const PIECES = [
  '===\ntitle: Q\n===\n',
  '+++\n',
  '---\nclass: dark\n---\n',
  '[title: A]\n',
  '[box #a: x]\n',
  '[g t="]":]\n',
  '[figure src="a.svg" alt="]A":]\n',
  '[row:\n  [col: a]\n  [col: b]\n]\n',
  '[box:\n',
  ']\n',
  '```python\nprint("[box x=1: a]")\n```\n',
  '$$\nx\n$$\n',
  '"""\nnote\n"""\n',
  'Loose text ] here.\n',
  '[w\n',
]
const TYPED = ['a', ' ', '\n', '[', ']', ':', '"', '=', '`', '$', '+', '-']

describe('KAST-001: reading never stops on an internal error', () => {
  it('builds every text made of these lines and edits without throwing', () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom(...PIECES), { minLength: 1, maxLength: 10 }),
        fc.array(
          fc.record({ at: fc.nat(), typed: fc.constantFrom(...TYPED), drop: fc.boolean() }),
          { maxLength: 8 },
        ),
        (pieces, edits) => {
          let text = pieces.join('')
          for (const e of edits) {
            const at = e.at % (text.length + 1)
            text = e.drop
              ? text.slice(0, at) + text.slice(at + 1)
              : text.slice(0, at) + e.typed + text.slice(at)
          }
          expect(() => analyzeSource(text).tree).not.toThrow()
        },
      ),
      { numRuns: 300 },
    )
  })
})
