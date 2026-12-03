import { describe, expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../format'
import { readText, readWritten } from '../text'
import { tokenize } from '../tokens'
import { type Node, text, textOf, walk } from '../tree'
import { scanLines, structureFragment } from './lines'

function named(source: string, name: string): Node[] {
  const result: Node[] = []
  walk(readWritten(source).tree, (node) => {
    if (text(node, 'name') === name) result.push(node)
  })
  return result
}

describe('LANG-005, LANG-018, LANG-019: a multiline element may close after its final text', () => {
  it('reads the end bracket as structure and retains the body and its exact source range', () => {
    const source = '[subtitle:\n一文字の編集がスライドにすぐ反映されます。]\n[title: Next]\n'
    const result = readText(source)
    const subtitle = named(source, 'subtitle')[0]
    expect(subtitle && textOf(subtitle)).toBe('一文字の編集がスライドにすぐ反映されます。')
    expect(subtitle?.src && source.slice(subtitle.src.body.from, subtitle.src.body.to)).toBe(
      '一文字の編集がスライドにすぐ反映されます。',
    )
    expect(result.findings.map((f) => f.code)).not.toContain('unclosed-element')
    expect(named(source, 'title')).toHaveLength(1)
    const close = source.indexOf(']')
    expect(tokenize(source)).toContainEqual({ from: close, to: close + 1, tag: 'bracket' })
    const formatted = applyChanges(source, formatKoma(source).changes)
    expect(formatted).toBe(
      '[subtitle:\n  一文字の編集がスライドにすぐ反映されます。\n]\n[title: Next]\n',
    )
    expect(textOf(named(formatted, 'subtitle')[0] as Node)).toBe(textOf(subtitle as Node))
    expect(formatKoma(formatted).changes).toEqual([])
  })

  it('does not mistake Markdown brackets or escaped and code-span brackets for a close', () => {
    for (const body of [
      '[label](https://example.test)',
      '[reference]',
      '[^note]',
      '\\[literal]',
      'literal \\]',
      '`literal ]`',
      '$a]b$',
    ]) {
      const source = `[main:\n${body}\nend]\n`
      const element = named(source, 'main')[0]
      expect(element?.src && source.slice(element.src.body.from, element.src.body.to)).toBe(
        `${body}\nend`,
      )
      expect(readText(source).findings.map((f) => f.code)).not.toContain('unclosed-element')
    }
  })

  it('handles an inline close after a Markdown link, nested elements and CRLF without changing payload', () => {
    const source = '[main:\r\n  [custom:\r\n    [label](https://example.test)]  \r\n]\r\n'
    const box = named(source, 'custom')[0]
    expect(box?.src && source.slice(box.src.body.from, box.src.body.to)).toBe(
      '    [label](https://example.test)',
    )
    expect(named(source, 'main')[0]?.src?.to).toBe(source.lastIndexOf(']') + 2)
    const formatted = applyChanges(source, formatKoma(source).changes)
    expect(formatted).toBe(
      '[main:\r\n  [custom:\r\n    [label](https://example.test)\r\n  ]\r\n]\r\n',
    )
    expect(formatKoma(formatted).changes).toEqual([])
  })

  it('does not treat an opening bracket inside a link or image destination as structure', () => {
    for (const body of ['[link](https://example.test/a[b)', '![alt](image[a.png)']) {
      const source = `[main:\n  ${body}]\n`
      const element = named(source, 'main')[0]
      expect(element?.src && source.slice(element.src.body.from, element.src.body.to)).toBe(
        `  ${body}`,
      )
      expect(readText(source).findings.map((f) => f.code)).not.toContain('unclosed-element')
    }
  })

  it('preserves unfinished input rather than consuming the following source', () => {
    const source = '[subtitle:\nunfinished [label]\n[title: Other]\n'
    expect(readText(source).findings.map((f) => f.code)).toContain('unclosed-element')
    expect(scanLines(source).lines[0]?.kind).toBe('text')
  })

  it('keeps the final text when copying a nested element to a different depth', () => {
    const source = '[main:\n  [custom:\n    Content]\n]\n'
    const child = named(source, 'custom')[0]
    if (!child?.src) throw Error('Missing child')
    const moved = structureFragment(source, child.src.from, child.src.to)
    expect(moved).toBe('[custom:\n  Content]')
    expect(textOf(named(moved ?? '', 'custom')[0] as Node)).toBe('Content')
  })

  it('ignores bracket-like endings inside a fenced code block', () => {
    const source = '[main:\n  ```text\n  code ]\n  ```\n  end]\n'
    const body = named(source, 'main')[0]
    expect(body?.src && source.slice(body.src.body.from, body.src.body.to)).toBe(
      '  ```text\n  code ]\n  ```\n  end',
    )
    expect(readText(source).findings.map((f) => f.code)).not.toContain('unclosed-element')
  })
})
