import { describe, expect, it } from 'vitest'
import { formatKoma } from '../format'
import { parseWithDiagnostics } from '../parser'
import { readText } from '../text'
import { scanLines } from './lines'

const tabs = (source: string) => readText(source).findings.filter((f) => f.code === 'tab-indent')
const fixed = (source: string) => {
  let out = source
  for (const f of [...tabs(source)].sort((a, b) => (b.fix?.from ?? 0) - (a.fix?.from ?? 0)))
    if (f.fix) out = out.slice(0, f.fix.from) + f.fix.insert + out.slice(f.fix.to)
  return out
}

describe('LANG-019: a tab in an element’s margin', () => {
  it('is a warning with a fix that writes two spaces for each tab', () => {
    const source = '[col:\n\t[box: Inside]\n]\n'
    expect(tabs(source)).toEqual([
      {
        level: 'warning',
        code: 'tab-indent',
        line: 2,
        range: { from: 6, to: 7 },
        fix: { from: 6, to: 7, insert: '  ' },
      },
    ])
    const after = fixed(source)
    expect(after).toBe('[col:\n  [box: Inside]\n]\n')
    expect(tabs(after)).toEqual([])
    // As written the line is text; fixed, it is the element it was meant to be.
    const kinds = (text: string) =>
      scanLines(text)
        .lines.filter((line) => line.text.trim())
        .map((line) => line.kind)
    expect(kinds(source)).toEqual(['open', 'text', 'close'])
    expect(kinds(after)).toEqual(['open', 'one', 'close'])
  })

  it('is said for one-line elements and openers at any depth, with tabs and spaces mixed', () => {
    const source = '[col:\n  [row:\n\t\t[box: A]\n  \t[box:\n      B\n    ]\n  ]\n]\n'
    expect(tabs(source).map((f) => f.line)).toEqual([3, 4])
    const after = fixed(source)
    expect(after).toBe('[col:\n  [row:\n    [box: A]\n    [box:\n      B\n    ]\n  ]\n]\n')
    expect(tabs(after)).toEqual([])
  })

  it('is not said where the margin is not the element’s depth, or before a closer', () => {
    // Three tabs inside one element are six spaces: Markdown, not the element's margin.
    expect(tabs('[col:\n\t\t\t[box: A]\n]\n')).toEqual([])
    // A closer is read whatever its margin.
    expect(tabs('[col:\n  [box:\n    A\n\t]\n]\n')).toEqual([])
  })

  it('is said the same by the Koma AST, and the formatter leaves the line as it reads', () => {
    const source = '[col:\n\t[box: Inside]\n]\n'
    expect(
      parseWithDiagnostics(source)
        .diagnostics.filter((d) => d.code === 'tab-indent')
        .map((d) => d.level),
    ).toEqual(['warning'])
    expect(formatKoma(source).skipped.some((f) => f.code === 'tab-indent')).toBe(false)
  })

  it('is not said for tabs in text, fences, code, math, diagrams, settings, CSS or notes', () => {
    for (const source of [
      '[col:\n\tSome text with a tab margin.\n]\n',
      '[col:\n\t- a list item\n]\n',
      '[col:\n\t[link](https://example.com)\n]\n',
      '\t[box: At the page, where no margin is structural]\n',
      '[col:\n```\n\t[box: In a fence]\n```\n]\n',
      '[code:\n\t[box: In code]\n]\n',
      '[math:\n\t[x]\n]\n',
      '[diagram:\n\t[box: In a diagram]\n]\n',
      '===\ntitle: A\ncss: |\n\t.a { color: red }\n===\n[box: A]\n',
      '[box: A]\n"""\n\t[box: In notes]\n"""\n',
    ])
      expect(tabs(source), source).toEqual([])
  })
})
