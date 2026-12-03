import { describe, expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../format'
import { scanLines } from '../parser/lines'
import { meaning } from '../semantics/meaning'
import { readText } from '../text'
import { tokenize } from '../tokens'
import { type Node, walk } from '../tree'
import { payloadMargin, payloadMargins } from './payload'

const all = (source: string, head: string) => {
  const found: Node[] = []
  walk(readText(source).tree, (n) => {
    if (n.head === head) found.push(n)
    return undefined
  })
  return found
}
const roles = (source: string) => tokenize(source).map((t) => [t.tag, source.slice(t.from, t.to)])

describe('LANG-004, LANG-011, LANG-018, LANG-019: structural payload margins', () => {
  it('removes exactly the structural budget and leaves excess ASCII spaces and tabs as payload', () => {
    expect(payloadMargin('    text', 1)).toBe(2)
    expect(payloadMargin('    text', 2)).toBe(4)
    expect(payloadMargin(' text', 1)).toBe(1)
    expect(payloadMargin('\ttext', 1)).toBe(0)
    const source = '[main:\n    Visible prefix\n  Next\n]\n'
    expect(all(source, 'p')[0]?.children).toEqual([
      '  Visible prefix',
      { head: 'br', attrs: [], children: [] },
      'Next',
    ])
    const margins = payloadMargins(scanLines(source).lines)
    expect(margins.get(source.indexOf('    Visible'))).toBe(2)
  })
  it('reads deep structural margins as paragraphs, lists and horizontal rules, never indented code', () => {
    const source =
      '[main:\n  [col:\n    Text\n\n    ***\n\n    - parent\n      - child\n  ]\n  [col: Second]\n]\n'
    expect(all(source, 'hr')).toHaveLength(1)
    expect(all(source, 'ul')).toHaveLength(2)
    expect(all(source, 'pre')).toHaveLength(0)
    expect(roles(source).filter(([tag]) => tag === 'code-block')).toEqual([])
    expect(roles(source)).toContainEqual(['text', 'Text'])
    const normalized = applyChanges(source, formatKoma(source).changes)
    expect(normalized).toBe(source)
  })
  it('keeps fence code and math indentation beyond the structural margin', () => {
    const source =
      '[main:\n  [box:\n    ```text\n      print("keep")\n    ```\n\n    $$\n      x + y\n    $$\n  ]\n]\n'
    expect(all(source, 'pre')[0]?.children).toEqual(['  print("keep")'])
    expect(all(source, 'eq')).toHaveLength(1)
    expect(roles(source)).toContainEqual(['code-block', 'print("keep")'])
    expect(roles(source).some(([tag, text]) => tag === 'math' && text?.includes('x + y'))).toBe(
      true,
    )
  })
  it('keeps raw UTF-16 ranges for repeated normalized Markdown at different nesting depths', () => {
    const source = '[main:\n  **😀 bold**\n  [box:\n    **😀 bold**\n  ]\n]\n'
    const strong = tokenize(source).filter((t) => t.tag === 'strong')
    expect(strong.map((t) => source.slice(t.from, t.to))).toEqual(['😀 bold', '😀 bold'])
    expect(strong.map((t) => t.from)).toEqual([source.indexOf('😀'), source.lastIndexOf('😀')])
  })
  it('keeps excess indentation as text in the reader, highlighter and formatter', () => {
    for (const source of [
      '[title:     **Leading**]',
      '[main:\n      **Leading**\n  [col:\n        **Nested**\n  ]\n]',
    ]) {
      expect(all(source, 'pre')).toHaveLength(0)
      expect(all(source, 'strong').length).toBeGreaterThan(0)
      expect(roles(source).filter(([tag]) => tag === 'code-block')).toEqual([])
      expect(roles(source).some(([tag]) => tag === 'strong')).toBe(true)
      const formatted = applyChanges(source, formatKoma(source).changes)
      expect(formatKoma(formatted).changes).toEqual([])
      expect(meaning(formatted)).toBe(meaning(source))
    }
    expect(all('[title:     Leading]', 'p')[0]?.children).toEqual(['    Leading'])
    expect(all('[main:\n      Leading\n]', 'p')[0]?.children).toEqual(['    Leading'])
    expect(all('[main:\n      \\# Literal  \n]', 'p')[0]?.children).toEqual(['    # Literal  '])
    expect(all('[title:     \\*literal*]', 'p')[0]?.children).toEqual(['    *literal*'])
  })
})

it('LANG-005, LANG-019: exactly one optional space after a one-line colon is syntax', () => {
  for (const [written, payload] of [
    ['[label:文章]', '文章'],
    ['[label: 文章]', '文章'],
    ['[label:  文章]', ' 文章'],
    ['[label:   文章 ]', '  文章 '],
    ['[label:\t文章]', '\t文章'],
  ] as const) {
    const line = scanLines(written).lines[0]
    expect(line?.kind).toBe('one')
    if (line?.kind !== 'one') throw Error('Missing one-line Koma')
    expect(written.slice(line.content.from, line.content.to)).toBe(payload)
    const formatted = applyChanges(written, formatKoma(written).changes)
    expect(formatted).toBe(`[label: ${payload}]`)
    expect(formatKoma(formatted).changes).toEqual([])
    const next = scanLines(formatted).lines[0]
    if (next?.kind !== 'one') throw Error('Missing formatted one-line Koma')
    expect(formatted.slice(next.content.from, next.content.to)).toBe(payload)
  }
  expect(all('[label:  文章]', 'p')[0]?.children).toEqual([' 文章'])
})
