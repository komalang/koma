import { expect, it } from 'vitest'
import { text as attrText, textOf } from '../lang/tree'
import { parseMarkdownContent, readMarkdownContent } from './read'

it('PRS-002, CODE-001: body code keeps language, metadata and literal delimiters', () => {
  const source = '```typescript {1,3}\nconst x = 1\n---\n```\n\n    indented code\n'
  const blocks = readMarkdownContent(source)
  expect(blocks.map((block) => block.head)).toEqual(['pre', 'pre'])
  const [fenced, indented] = blocks
  if (!fenced || !indented) throw new Error('Missing code blocks')
  expect(attrText(fenced, 'lang')).toBe('typescript')
  expect(attrText(fenced, 'meta')).toBe('{1,3}')
  expect(textOf(fenced)).toBe('const x = 1\n---')
  expect(attrText(indented, 'indented')).toBe('true')
  expect(textOf(indented)).toBe('indented code')
})

it('PRS-002: old document directives stay text and ranges index the unchanged input', () => {
  const source = ':::box {x=10}\r\nLiteral body\r\n:::\r\n\r\n::title::\r\n'
  const blocks = readMarkdownContent(source)
  expect(blocks.map((block) => block.head)).toEqual(['p', 'p'])
  const first = blocks[0]
  if (!first?.at) throw new Error('Missing source range')
  expect(source.slice(first.at.from, first.at.to)).toBe(':::box {x=10}\r\nLiteral body\r\n:::\r')
  expect(textOf(first)).toContain(':::box')
  expect(textOf(blocks[1] ?? first).trim()).toBe('::title::')
})

it('BOX-011, BOX-012: a shared content parse preserves CRLF and emoji ranges without page semantics', () => {
  const source = '---\r\n😀 **bold** $x$\r\n---\r\n\r\n:::slot name=title\r\nLiteral\r\n:::\r\n'
  const content = parseMarkdownContent(source)
  expect(content.text).toBe(source)
  expect(content.tree.length).toBe(source.length)
  expect(content.tree.toString()).not.toMatch(/Directive|Frontmatter/)
  expect(content.blocks).toEqual(readMarkdownContent(source))
  const bold = content.tree.topNode.getChild('SetextHeading2')?.getChild('StrongEmphasis')
  expect(bold && source.slice(bold.from, bold.to)).toBe('**bold**')
})
