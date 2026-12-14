import { describe, expect, it } from 'vitest'
import { applyChanges, formatKoma } from './format'
import { readText } from './text'
import type { Child } from './tree'

const formatted = (source: string) => applyChanges(source, formatKoma(source).changes)
const meaning = (source: string) => {
  const read = readText(source)
  const strip = (child: Child): unknown =>
    typeof child === 'string' ? child : [child.head, child.attrs, child.children.map(strip)]
  return {
    tree: strip(read.tree),
    findings: read.findings.map((f) => f.code),
    settings: read.settings,
  }
}

describe('LANG-019: only a single plain text payload stays on one line', () => {
  it('keeps single plain text and expands inline Markdown without changing meaning', () => {
    const source =
      '[title: Plain]\n[subtitle: **Important** words]\n[box .tint: [link](https://example.test)]\n'
    const result = formatted(source)
    expect(result).toBe(
      '[title: Plain]\n[subtitle:\n  **Important** words\n]\n[box .tint:\n  [link](https://example.test)\n]\n',
    )
    expect(meaning(result)).toEqual(meaning(source))
    expect(formatKoma(result).changes).toEqual([])
  })
  it('preserves intentional spaces and multiline nesting with the same meaning', () => {
    const source = '[main:\n  [box:   **Bold**]\n  [box: Plain]\n]\n'
    const result = formatted(source)
    expect(result).toBe('[main:\n  [box:\n      **Bold**\n  ]\n  [box: Plain]\n]\n')
    expect(meaning(result)).toEqual(meaning(source))
    expect(formatKoma(result).changes).toEqual([])
  })
  it('leaves incomplete input untouched', () => {
    const source = '[box: **unfinished**\n'
    expect(formatted(source)).toBe(source)
  })
  it('formats an empty element as a multiline element', () => {
    const source = '[main:]\n'
    const result = formatted(source)
    expect(result).toBe('[main:\n]\n')
    expect(meaning(result)).toEqual(meaning(source))
    expect(formatKoma(result).changes).toEqual([])
  })
  it('keeps BOM, CRLF, unknown attributes, escapes and intentional whitespace intact', () => {
    const source = '\ufeff[box #n future=keep:   \\*literal* **bold**  ]\r\n'
    const result = formatted(source)
    expect(result).toBe('\ufeff[box #n future=keep:\r\n    \\*literal* **bold**  \r\n]\r\n')
    expect(meaning(result)).toEqual(meaning(source))
    expect(formatKoma(result).changes).toEqual([])
  })
  it('keeps literal punctuation and escaped Markdown as a single plain text', () => {
    const source = '[title: 2\\*3\\*4]\n[subtitle: \\*literal*]\n'
    expect(formatted(source)).toBe(source)
  })
  it('formats only the selected element and leaves other elements untouched', () => {
    const source = '[title: **A**]\n[subtitle: **B**]\n'
    const result = applyChanges(source, formatKoma(source, { from: 3, to: 3 }).changes)
    expect(result).toBe('[title:\n  **A**\n]\n[subtitle: **B**]\n')
    expect(meaning(result)).toEqual(meaning(source))
  })
  it('keeps ambiguous opening content while formatting independent elements in one pass', () => {
    const source = '[box: [box: **Nested**]\n]\n[box: **safe**]\n'.repeat(20)
    const result = formatted(source)
    expect(result.match(/\[box: \[box: \*\*Nested\*\*\]/g)).toHaveLength(20)
    expect(result.match(/\[box:\n {2}\*\*safe\*\*\n\]/g)).toHaveLength(20)
    expect(meaning(result)).toEqual(meaning(source))
    expect(formatKoma(result).changes).toEqual([])
  })
})
