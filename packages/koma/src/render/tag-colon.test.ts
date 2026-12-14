import { describe, expect, it } from 'vitest'
import { formatKoma } from '../core/lang/format'
import { applyChange, readText } from '../core/lang/text'
import { isElement, type Node, text, walk } from '../core/lang/tree'
import { buildDeck } from '../core/model/deck'
import { renderSlide } from './slide'

/** The names of the elements read from a text, in source order. */
function elements(source: string): string[] {
  return found(source).map((n) => text(n, 'name') ?? 'box')
}
function found(source: string): Node[] {
  const out: Node[] = []
  walk(readText(source).tree, (n: Node) => {
    if (isElement(n)) out.push(n)
    return true
  })
  return out
}
const codes = (source: string) => readText(source).findings.map((f) => f.code)
const fixed = (source: string, code: string) => {
  const finding = readText(source).findings.find((f) => f.code === code)
  return finding?.fix ? applyChange(source, finding.fix) : undefined
}

describe('every element ends its tag with `:`', () => {
  it('LANG-005, LANG-006: one-line and multiline tags are elements only with their colon', () => {
    expect(elements('[box x=10%: Text]\n')).toEqual(['box'])
    expect(elements('[box x=10%:\nText\n]\n')).toEqual(['box'])
    expect(elements('[box x=10%]\n')).toEqual([])
    expect(elements('[box x=10%\nText\n]\n')).toEqual([])
  })

  it('LANG-005: an empty element is written `[name:]`, and a name alone is text', () => {
    expect(elements('[title:]\n')).toEqual(['title'])
    expect(elements('[col:\n]\n')).toEqual(['col'])
    for (const line of ['[1] Smith 2020.', '[NOTE]', '[title]', '[box]', '[box.outline]'])
      expect(elements(`${line}\n`), line).toEqual([])
    expect(codes('[title]\n')).not.toContain('missing-colon')
    expect(codes('[NOTE]\n')).not.toContain('missing-colon')
  })

  it('LANG-006: a one-line tag with an id, a class or an attribute and no colon is missing-colon, held and fixed', () => {
    for (const [line, fix] of [
      ['[box #memo]', '[box #memo:]'],
      ['[box .card x=5%]', '[box .card x=5%:]'],
      ['[title x=5%]', '[title x=5%:]'],
    ] as const) {
      const source = `Before.\n${line}\nAfter.\n`
      expect(codes(source), line).toContain('missing-colon')
      expect(elements(source), line).toEqual([])
      // Held: it is not drawn, and the bare text around it does not take it in.
      const html = renderSlide(buildDeck(source, undefined).slides[0] ?? never())
      expect(html, line).not.toContain(line)
      expect(fixed(source, 'missing-colon'), line).toBe(`Before.\n${fix}\nAfter.\n`)
    }
  })

  it('LANG-006: a multiline opener without its colon is held whole with what it holds, and fixed', () => {
    const source = 'Before.\n[box x=10%\n  Inside.\n  [box: Child]\n]\nAfter.\n'
    expect(codes(source)).toContain('missing-colon')
    expect(elements(source)).toEqual([])
    const html = renderSlide(buildDeck(source, undefined).slides[0] ?? never())
    expect(html).not.toContain('Inside.')
    expect(html).not.toContain('Child')
    expect(html).toContain('Before.')
    expect(html).toContain('After.')
    const out = fixed(source, 'missing-colon')
    expect(out).toBe('Before.\n[box x=10%:\n  Inside.\n  [box: Child]\n]\nAfter.\n')
    expect(out && elements(out)).toEqual(['box', 'box'])
  })

  it('LANG-006: a known name followed by words and no colon is fixed with a colon after the name', () => {
    expect(fixed('[title Koma]\n', 'missing-colon')).toBe('[title: Koma]\n')
  })

  it('LANG-006: a backslash keeps any of these lines as text, with nothing said', () => {
    for (const line of ['\\[box x=10%]', '\\[box x=10%: Text]', '\\[title]'])
      expect(codes(`${line}\n`), line).toEqual([])
  })

  it('LANG-019: the formatter leaves a held tag as written and never adds its colon', () => {
    for (const source of ['[box   x=10%]\n', '[box   x=10%\n  a\n]\n'])
      expect(formatKoma(source).changes.some((c) => c.insert.includes(':'))).toBe(false)
  })
})

describe('a tag holds a name, an id, classes and key=value only', () => {
  it('LANG-004: a bare word keeps its text, is said, and does nothing, with no fix, `rtl` too', () => {
    // Public release keeps no compatibility for retired forms (2026-11-17): `rtl` is a bare word.
    for (const [source, word, range] of [
      ['[box #a rtl x=10%: Text]\n', 'rtl', { from: 8, to: 11 }],
      ['[box #a wide: Text]\n', 'wide', { from: 8, to: 12 }],
    ] as const) {
      const finding = readText(source).findings.find((f) => f.code === 'bare-word')
      expect(finding).toMatchObject({ level: 'warning', detail: word })
      expect(finding?.range).toEqual(range)
      expect(finding?.fix).toBeUndefined()
      expect(elements(source)).toEqual(['box'])
    }
    expect(found('[box #a rtl x=10%: Text]\n')[0]?.attrs.map(([key]) => key)).toEqual(['id', 'x'])
  })

  it('LANG-004: dir=rtl and dir=ltr are accepted', () => {
    expect(found('[box dir=rtl: Text]\n')[0]?.attrs).toEqual([
      ['dir', { type: 'word', value: 'rtl' }],
    ])
    expect(found('[box dir=ltr: Text]\n')[0]?.attrs).toEqual([
      ['dir', { type: 'word', value: 'ltr' }],
    ])
    expect(codes('[box dir=rtl: A]\n[box dir=ltr: B]\n')).toEqual([])
    expect(codes('[box dir=up: A]\n')).toContain('bad-value')
    const draw = (s: string) =>
      renderSlide(buildDeck(s, undefined).slides[0] ?? never()).replace(
        / data-(from|to)="\d+"/g,
        '',
      )
    expect(draw('[box dir=rtl: Text]\n')).toContain('Text')
  })

  it('LANG-004: a bare word in prose brackets does not make an element', () => {
    for (const line of ['[see figure: 3]', '[Note this: x]'])
      expect(elements(`${line}\n`), line).toEqual([])
  })
})

function never(): never {
  throw Error('Missing page')
}
