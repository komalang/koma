import { describe, expect, it } from 'vitest'
import type { Child, Node } from '../../tree'
import { parseBlocks } from './markdown'

/** A block as text, for comparing shapes: `ul(li(p("a" br() "b")))`. */
function shape(c: Child): string {
  if (typeof c === 'string') return JSON.stringify(c)
  const inner = c.children.map(shape).join(' ')
  return `${c.head}(${inner})`
}
const read = (text: string) => parseBlocks(text.split('\n')).map(shape)

describe('LANG-011: indented continuation lines stay inside the same list item', () => {
  it('keeps indented lines after a bullet or numbered item as <br> inside the same li', () => {
    expect(read('- First line\n  Second line')).toEqual([
      'ul(li(p("First line" br() "Second line")))',
    ])
    expect(read('1. First line\n  Second line\n   Third line\n2. Next')).toEqual([
      'ol(li(p("First line" br() "Second line" br() "Third line")) li(p("Next")))',
    ])
  })

  it('parses inline math and emphasis on continuation lines with exact offsets', () => {
    const text =
      '- 固定結合のまま 278 ns の bSWAP (98.78%) と\n  150 ns の $\\sqrt{\\mathrm{bSWAP}}$ (99.34%) を達成'
    const lines = text.split('\n')
    const starts = [0, (lines[0]?.length ?? 0) + 1]
    const spans: { kind: string; from: number; to: number }[] = []
    const [ul] = parseBlocks(lines, starts, spans as never) as Node[]
    const li = ul?.children[0] as Node | undefined
    expect(ul && shape(ul)).toBe(
      'ul(li(p("固定結合のまま 278 ns の bSWAP (98.78%) と" br() "150 ns の " math("\\\\sqrt{\\\\mathrm{bSWAP}}") " (99.34%) を達成")))',
    )
    expect(li?.at).toEqual({ from: 0, to: text.length })
    const mathSpan = spans.find((s) => s.kind === 'math')
    expect(mathSpan && text.slice(mathSpan.from, mathSpan.to)).toBe('$\\sqrt{\\mathrm{bSWAP}}$')
  })

  it('keeps nested lists separate and continues nested items at indent + 2', () => {
    expect(read('- Parent\n  - Child\n    Child cont\n  - Child 2')).toEqual([
      'ul(li(p("Parent") ul(li(p("Child" br() "Child cont")) li(p("Child 2")))))',
    ])
    // A line at the nested child's own indent is not a continuation of the child.
    expect(read('- Parent\n  - Child\n  After')).toEqual([
      'ul(li(p("Parent") ul(li(p("Child")))))',
      'p("  After")',
    ])
  })

  it('does not swallow blank lines, rules, fences, headings, math blocks, or tables as continuations', () => {
    expect(read('- One\n\n  Paragraph')).toEqual(['ul(li(p("One")))', 'p("  Paragraph")'])
    expect(read('- One\n  ***')).toEqual(['ul(li(p("One")))', 'hr()'])
    expect(read('- One\n  ```ts\n  x\n  ```')).toEqual(['ul(li(p("One")))', 'pre("  x")'])
    expect(read('- One\n  # Heading')).toEqual(['ul(li(p("One")))', 'h("Heading")'])
    expect(read('- One\n  $$x$$')).toEqual(['ul(li(p("One")))', 'eq("x")'])
    expect(read('- One\n  | A | B |\n  | - | - |\n  | 1 | 2 |')).toEqual([
      'ul(li(p("One")))',
      'table(tr(th("A") th("B")) tr(td("1") td("2")))',
    ])
  })
})
