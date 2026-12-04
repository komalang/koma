import { describe, expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../../format'
import { readText, readWritten } from '../../text'
import { tokenize } from '../../tokens'
import { type Node, text, textOf, walk } from '../../tree'

function named(source: string, name: string): Node[] {
  const result: Node[] = []
  walk(readWritten(source).tree, (node) => {
    if (text(node, 'name') === name) result.push(node)
  })
  return result
}

describe('LANG-004, LANG-018, LANG-019: a multiline element can start content after its colon', () => {
  const source =
    '[main:**試す:** title の中を「センサーの比較」に変えます。\n\n  **確かめる:** スライドのタイトルだけが変わり、subtitle はそのままです。\n\n  2つのセンサーを比べる実験です。\n]\n'
  it('reads, colors and formats the original example without losing paragraphs', () => {
    const body = named(source, 'main')[0]
    expect(body && textOf(body)).toContain('title の中を「センサーの比較」に変えます。')
    expect(body && textOf(body)).toContain('2つのセンサーを比べる実験です。')
    expect(readText(source).findings.map((f) => f.code)).not.toContain('unclosed-element')
    const strong = tokenize(source).filter((t) => t.tag === 'strong')
    expect(strong.map((t) => source.slice(t.from, t.to))).toEqual(['試す:', '確かめる:'])
    const formatted = applyChanges(source, formatKoma(source).changes)
    expect(formatted).toBe(source.replace('[main:**', '[main:\n  **'))
    expect(textOf(named(formatted, 'main')[0] as Node)).toBe(textOf(body as Node))
    expect(formatKoma(formatted).changes).toEqual([])
  })
  it('keeps an unfinished opener intact with a diagnostic', () => {
    const partial = '[main: unfinished\n[title: Another]\n'
    expect(readText(partial).findings.map((f) => f.code)).toContain('unclosed-element')
    expect(applyChanges(partial, formatKoma(partial).changes)).toBe(partial)
  })
  it('keeps first-line whitespace after the optional separator and later excess indentation', () => {
    for (const n of [0, 1, 2, 4]) {
      const first = ' '.repeat(n)
      const body = `${' '.repeat(Math.max(0, n - 1))}Alpha`
      const written = `[main:${first}Alpha\n    Beta\n]\n`
      const element = named(written, 'main')[0]
      const paragraph = element?.children.find(
        (child) => typeof child !== 'string' && child.head === 'p',
      )
      expect(paragraph && typeof paragraph !== 'string' && paragraph.children[0]).toBe(body)
      expect(paragraph && typeof paragraph !== 'string' && paragraph.children[2]).toBe('  Beta')
      const formatted = applyChanges(written, formatKoma(written).changes)
      expect(formatted).toBe(`[main:\n  ${body}\n    Beta\n]\n`)
      expect(formatKoma(formatted).changes).toEqual([])
    }
  })
  it('keeps a whitespace-only opening payload in its source range and during formatting', () => {
    const source = '[main:   \n  Alpha\n]\n'
    const body = named(source, 'main')[0]
    expect(body?.src && source.slice(body.src.body.from, body.src.body.to)).toBe('  \n  Alpha')
    const formatted = applyChanges(source, formatKoma(source).changes)
    expect(formatted).toBe('[main:\n    \n  Alpha\n]\n')
    expect(formatKoma(formatted).changes).toEqual([])
  })
  it('handles links, nested opening content, inline closes and CRLF', () => {
    const written =
      '[main: [label](https://example.test)\r\n  [custom: First\r\n    Second]\r\n]\r\n'
    expect(named(written, 'main')).toHaveLength(1)
    expect(textOf(named(written, 'custom')[0] as Node)).toContain('First')
    expect(textOf(named(written, 'custom')[0] as Node)).toContain('Second')
    const formatted = applyChanges(written, formatKoma(written).changes)
    expect(formatted).toBe(
      '[main:\r\n  [label](https://example.test)\r\n  [custom:\r\n    First\r\n    Second\r\n  ]\r\n]\r\n',
    )
    expect(formatKoma(formatted).changes).toEqual([])
  })
  it('keeps bracket-looking text in a fence begun on the opening line', () => {
    const written = '[main: ```js\n  const s = "]"\n  ```\n  After\n]\n'
    const element = named(written, 'main')[0]
    expect(element?.src?.body.to).toBe(written.lastIndexOf(']') - 1)
    expect(element && textOf(element)).toContain('const s = "]"')
    expect(element && textOf(element)).toContain('After')
    expect(readText(written).findings.map((f) => f.code)).not.toContain('unclosed-element')
  })
  it('keeps bracket-looking text in math begun on the opening line', () => {
    const written = '[main: $$\n  x_{[i]}\n  $$\n  After\n]\n'
    const element = named(written, 'main')[0]
    expect(element && textOf(element)).toContain('x_{[i]}')
    expect(element && textOf(element)).toContain('After')
    expect(readText(written).findings.map((f) => f.code)).not.toContain('unclosed-element')
  })
})
