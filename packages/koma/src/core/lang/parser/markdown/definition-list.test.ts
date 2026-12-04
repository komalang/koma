import { describe, expect, it } from 'vitest'
import type { Child, Node } from '../../tree'
import { parseBlocks } from './markdown'

/** A block as text, for comparing shapes: `dl(dt[..] dd[..])`. */
function shape(c: Child): string {
  if (typeof c === 'string') return JSON.stringify(c)
  const inner = c.children.map(shape).join(' ')
  return `${c.head}(${inner})`
}
const read = (text: string) => parseBlocks(text.split('\n')).map(shape)

describe('LANG-030: a definition list is a term, then lines that start with `: `', () => {
  it('reads one term and its description', () => {
    expect(read('Transmon\n: A superconducting circuit')).toEqual([
      'dl(dt("Transmon") dd(p("A superconducting circuit")))',
    ])
  })

  it('reads several terms, with or without a blank line between them', () => {
    const together = read('A\n: one\nB\n: two')
    const apart = read('A\n: one\n\nB\n: two')
    expect(together).toEqual(['dl(dt("A") dd(p("one")) dt("B") dd(p("two")))'])
    expect(apart).toEqual(together)
  })

  it('gives a term more than one description', () => {
    expect(read('A\n: one\n: two')).toEqual(['dl(dt("A") dd(p("one")) dd(p("two")))'])
  })

  it('goes on with an indented line as the same description', () => {
    expect(read('A\n: one\n  more')).toEqual(['dl(dt("A") dd(p("one" br() "more")))'])
  })

  it('reads the marks inside the term and the description', () => {
    expect(read('**Ion trap**\n: uses $n$ ions')).toEqual([
      'dl(dt(strong("Ion trap")) dd(p("uses " math("n") " ions")))',
    ])
  })

  it('leaves a `: ` line that follows no one-line paragraph as text', () => {
    expect(read(': alone')).toEqual(['p(": alone")'])
    expect(read('First line\nsecond line\n: not a definition')).toEqual([
      'p("First line" br() "second line" br() ": not a definition")',
    ])
    expect(read('- item\n: after a list')).toEqual(['ul(li(p("item")))', 'p(": after a list")'])
  })

  it('leaves a colon with no space after it as text', () => {
    expect(read('Ratio\n:1')).toEqual(['p("Ratio" br() ":1")'])
  })

  it('ends at a paragraph that is not a term', () => {
    expect(read('A\n: one\n\nAfter.')).toEqual(['dl(dt("A") dd(p("one")))', 'p("After.")'])
  })
})

describe('LANG-030: where each part is, for the editor and the tagger', () => {
  it('marks the list with the lines it was read from and records each `:`', () => {
    const text = 'A\n: one\nB\n: two'
    const lines = text.split('\n')
    const starts = lines.map((_, k) => lines.slice(0, k).join('\n').length + (k ? 1 : 0))
    const spans: { kind: string; from: number; to: number }[] = []
    const [dl] = parseBlocks(lines, starts, spans as never) as Node[]
    expect(dl?.at).toEqual({ from: 0, to: text.length })
    const marks = spans.filter((s) => s.kind === 'mark').map((s) => text.slice(s.from, s.to))
    expect(marks).toEqual([':', ':'])
  })
})
