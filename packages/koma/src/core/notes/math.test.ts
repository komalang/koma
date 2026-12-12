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

  it('FMT-011 FMT-012: an unclosed dollar or price never swallows a later inline formula', () => {
    const typing = '閾値 $p が $\\mathcal{N} \\ge 0.21$ を維持'
    expect(outline(parseMarkdownContent(typing).tree, typing, MATH)).toEqual([
      'InlineMath:$\\mathcal{N} \\ge 0.21$',
      'MathText:\\mathcal{N} \\ge 0.21',
    ])

    const closed = '閾値 $p$ が $\\mathcal{N} \\ge 0.21$ を維持'
    expect(outline(parseMarkdownContent(closed).tree, closed, MATH)).toEqual([
      'InlineMath:$p$',
      'MathText:p',
      'InlineMath:$\\mathcal{N} \\ge 0.21$',
      'MathText:\\mathcal{N} \\ge 0.21',
    ])

    const priceThenMath = 'costs $5 when $x > 0$'
    expect(outline(parseMarkdownContent(priceThenMath).tree, priceThenMath, MATH)).toEqual([
      'InlineMath:$x > 0$',
      'MathText:x > 0',
    ])

    const escapedInside = 'value $\\$5$ here'
    expect(outline(parseMarkdownContent(escapedInside).tree, escapedInside, MATH)).toEqual([
      'InlineMath:$\\$5$',
      'MathText:\\$5',
    ])
  })
})
