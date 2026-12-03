import { describe, expect, it } from 'vitest'
import { textOf } from '../lang/tree'
import { parseMarkdownContent } from './read'

describe('TBL-006: one-column content parsing', () => {
  it.each(['\n', '\r\n'])('keeps UTF-16 positions and source with %j', (ending) => {
    const source = [
      'Before 😀',
      '',
      '| 日本 **語**',
      ':---:',
      '| a\\|b',
      'plain 😀',
      '',
      'After',
    ].join(ending)
    const content = parseMarkdownContent(source)
    expect(content.text).toBe(source)
    expect(content.tree.length).toBe(source.length)
    expect(content.blocks.map((node) => node.head)).toEqual(['p', 'table', 'p'])
    const cells: string[] = []
    content.tree.iterate({
      enter(node) {
        if (node.name === 'TableCell') cells.push(source.slice(node.from, node.to))
      },
    })
    expect(cells).toEqual(['日本 **語**', 'a\\|b', 'plain 😀'])
    const block = content.blocks[1]
    const table = content.tree.topNode.getChild('Table')
    if (!block || !table) throw new Error('Table missing')
    expect(textOf(block)).toContain('a|b')
    expect(source.slice(table.from, table.to)).toBe(
      source.slice(source.indexOf('| 日本'), source.indexOf(`${ending}${ending}After`)) +
        (ending === '\r\n' ? '\r' : ''),
    )
    expect(parseMarkdownContent(source).tree.toString()).toBe(content.tree.toString())
  })

  it.each([
    ['> | Name\n> ---\n> | Alice\n', 'Blockquote'],
    ['- | Name\n  ---\n  Alice |\n', 'BulletList'],
    ['Before\n| Name\n---\n| Alice', 'Paragraph'],
  ])('respects enclosing blocks and paragraph interruption: %s', (source, outer) => {
    const tree = parseMarkdownContent(source).tree
    expect(tree.topNode.firstChild?.name).toBe(outer)
    const cells: string[] = []
    tree.iterate({
      enter(node) {
        if (node.name === 'TableCell') cells.push(source.slice(node.from, node.to))
      },
    })
    expect(cells).toEqual(['Name', 'Alice'])
  })

  it.each([
    ['Name\n---\nAlice', 'SetextHeading2'],
    ['Name\\|\n---\nAlice', 'SetextHeading2'],
    ['| Name\nnot a delimiter\nAlice', 'Paragraph'],
    ['| Name\n--- | ---\nAlice', 'Paragraph'],
    ['```\n| Name\n---\nAlice\n```', 'FencedCode'],
    ['    | Name\n    ---\n    Alice', 'CodeBlock'],
  ])('preserves non-table input: %s', (source, first) => {
    const content = parseMarkdownContent(source)
    expect(content.tree.topNode.firstChild?.name).toBe(first)
    expect(content.tree.topNode.getChild('Table')).toBeNull()
    expect(content.text).toBe(source)
  })
})
