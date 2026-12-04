import { describe, expect, it } from 'vitest'
import { parseMarkdownContent } from './read'

/** The top-level blocks of `text` with their text, and every footnote reference in it. */
function shape(text: string) {
  const { tree } = parseMarkdownContent(text)
  const blocks: string[] = []
  const references: string[] = []
  const top = tree.topNode
  for (let child = top.firstChild; child; child = child.nextSibling)
    blocks.push(`${child.name}:${text.slice(child.from, child.to)}`)
  tree.iterate({
    enter(node) {
      if (node.name === 'FootnoteReference') references.push(text.slice(node.from, node.to))
    },
  })
  return { blocks, references }
}

describe('footnotes', () => {
  it('FMT-020: [^label] marks a note and a paragraph starting [^label]: defines it', () => {
    expect(
      shape('A claim[^1] and another[^a].\n\n[^1]: A. Author, Journal **5**, 1 (2024).\n'),
    ).toEqual({
      blocks: [
        'Paragraph:A claim[^1] and another[^a].',
        'FootnoteDefinition:[^1]: A. Author, Journal **5**, 1 (2024).',
      ],
      references: ['[^1]', '[^a]'],
    })
  })

  it('FMT-020: definitions one after another are each their own, and a definition runs over its lines', () => {
    expect(
      shape('[^1]: First, http://example.com\n[^2]: Second\n  goes on.\n\nText.\n').blocks,
    ).toEqual([
      'FootnoteDefinition:[^1]: First, http://example.com',
      'FootnoteDefinition:[^2]: Second\n  goes on.',
      'Paragraph:Text.',
    ])
  })

  it('FMT-020: brackets with a blank, or with nothing, are not notes', () => {
    expect(shape('Not [^ one] nor [^].\n').references).toEqual([])
    expect(shape('[link](https://example.com) and [^x]\n').references).toEqual(['[^x]'])
  })
})
