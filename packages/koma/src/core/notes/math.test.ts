import type { Tree } from '@lezer/common'
import { describe, expect, it } from 'vitest'
import { parseMarkdownContent } from './read'

/** The named nodes of a tree, as `Name` or `Name:text` for leaves of interest. */
function outline(tree: Tree, text: string, names: readonly string[]): string[] {
  const out: string[] = []
  tree.iterate({
    enter(node) {
      if (names.includes(node.name)) out.push(`${node.name}:${text.slice(node.from, node.to)}`)
    },
  })
  return out
}

const MATH = ['InlineMath', 'MathText', 'MathBlock']

describe('notes: math', () => {
  it('FMT-011: parses inline math', () => {
    const text = 'Duffing ($\\hbar = 1$) model'
    expect(outline(parseMarkdownContent(text).tree, text, MATH)).toEqual([
      'InlineMath:$\\hbar = 1$',
      'MathText:\\hbar = 1',
    ])
  })

  it('FMT-011: parses a display block on its own lines and on one line', () => {
    const multi = '$$\nH = \\omega\n$$\n'
    expect(outline(parseMarkdownContent(multi).tree, multi, ['MathBlock', 'MathText'])).toEqual([
      'MathBlock:$$\nH = \\omega\n$$',
      'MathText:H = \\omega',
    ])
    const single = '$$ a + b $$'
    expect(outline(parseMarkdownContent(single).tree, single, ['MathText'])).toEqual([
      'MathText: a + b ',
    ])
  })

  it('FMT-011: keeps underscores inside math out of emphasis', () => {
    const text = 'see $a_b_c$ here'
    expect(outline(parseMarkdownContent(text).tree, text, ['Emphasis', 'InlineMath'])).toEqual([
      'InlineMath:$a_b_c$',
    ])
  })

  it('FMT-012: treats an escaped dollar as text', () => {
    const text = 'costs \\$5 and \\$10'
    expect(outline(parseMarkdownContent(text).tree, text, MATH)).toEqual([])
  })

  it('FMT-012: does not read prices as math', () => {
    const text = 'between $5 and $10'
    expect(outline(parseMarkdownContent(text).tree, text, MATH)).toEqual([])
  })
})
