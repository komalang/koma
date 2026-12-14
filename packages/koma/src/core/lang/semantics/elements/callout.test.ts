import { describe, expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../../format'
import { readText } from '../../text'
import { type Node, nodes, text } from '../../tree'

const codes = (src: string) => readText(src).findings.map((f) => [f.code, f.level, f.detail])
/** Every callout in the deck, at any depth, in the order written. */
const callouts = (src: string) => {
  const found: Node[] = []
  const walk = (n: Node) => {
    if (text(n, 'name') === 'callout') found.push(n)
    for (const child of nodes(n)) walk(child)
  }
  walk(readText(src).tree)
  return found
}
const ENDINGS = { LF: '\n', CRLF: '\r\n', CR: '\r' } as const

describe('LANG-028: a callout is a box with a marker column', () => {
  for (const [name, eol] of Object.entries(ENDINGS)) {
    const lines = (...l: string[]) => l.join(eol) + eol

    it(`reads one-line, many-line and nested callouts, with a box's attributes (${name})`, () => {
      const src = lines(
        '[callout #tip .fill marker="✔" x=10% y=20% w=30% style="background-color: #fde68a": Short]',
        '[callout:',
        '  A paragraph.',
        '',
        '  - a list',
        '  [callout marker="⚠": Nested]',
        ']',
        '[col:',
        '  [callout: In a column]',
        ']',
      )
      expect(codes(src)).toEqual([])
      const [tip, open, nested, column] = callouts(src)
      expect(text(tip as Node, 'id')).toBe('tip')
      expect(text(tip as Node, 'class')).toBe('fill')
      expect(text(tip as Node, 'marker')).toBe('✔')
      expect(text(open as Node, 'marker')).toBeUndefined()
      expect(text(nested as Node, 'marker')).toBe('⚠')
      expect(column).toBeDefined()
    })

    it(`formats a callout as other containers are indented (${name})`, () => {
      const src = lines('[callout marker="⚠"  x=5%:', 'Words', '[callout:', 'Deeper', ']', ']')
      const formatted = applyChanges(src, formatKoma(src).changes)
      expect(formatted).toBe(
        lines('[callout x=5% marker="⚠":', '  Words', '  [callout:', '    Deeper', '  ]', ']'),
      )
      expect(codes(formatted)).toEqual([])
    })

    it(`takes one emoji, one symbol or none, says bad-value for an empty value, and keeps the source (${name})`, () => {
      for (const value of ['""', '"  "']) {
        const src = lines(`[callout marker=${value}: Text]`)
        expect(codes(src), value).toEqual([['bad-value', 'warning', 'marker']])
        expect(applyChanges(src, formatKoma(src).changes)).toBe(src)
      }
      for (const value of [
        '"✔"',
        '"💡"',
        '"👍🏽"',
        '"🇯🇵"',
        '"1️⃣"',
        '"!"',
        '"？"',
        '"⇒"',
        '"∴"',
        '"※"',
        '"ⓘ"',
        '"★"',
        'none',
      ])
        expect(codes(lines(`[callout marker=${value}: Text]`)), value).toEqual([])
    })

    it(`LANG-028: says text-marker for a text, a letter or a digit, with the value, and keeps the source (${name})`, () => {
      for (const [value, said] of [
        ['"代償"', '代償'],
        ['Note', 'Note'],
        ['"次の 課題"', '次の 課題'],
        ['A', 'A'],
        ['"7"', '7'],
        ['"⚠⚠"', '⚠⚠'],
      ] as const) {
        const src = lines(`[callout marker=${value}: Text]`)
        expect(codes(src), value).toEqual([['text-marker', 'warning', said]])
        expect(applyChanges(src, formatKoma(src).changes)).toBe(src)
      }
    })

    it(`LANG-028: a badge class is an ordinary class: it is kept and says nothing (${name})`, () => {
      expect(codes(lines('[callout .badge marker="⚠": Text]'))).toEqual([])
    })

    it(`keeps marker= on a box silently, whatever its value (${name})`, () => {
      for (const value of ['"✔"', 'none', 'ab', '""'])
        expect(codes(lines(`[box marker=${value}: Text]`)), value).toEqual([])
    })

    it(`LANG-004: reads the old icon= as no attribute of its own, said as unknown (${name})`, () => {
      expect(codes(lines('[callout icon="✔": Text]'))).toEqual([
        ['unknown-attribute', 'warning', 'icon'],
      ])
    })
  }
})
