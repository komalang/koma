import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { printNode, printValue } from '../lang/core'
import { type Child, type Node, walk } from '../lang/tree'
import { parseMarkdownContent, readMarkdownContent } from './read'

/** Notes lowered and printed in the core's written form, each block on one line. */
const lowered = (text: string) => ({ children: readMarkdownContent(text) })
const flat = (c: Child): string =>
  typeof c === 'string'
    ? printNode(c)
    : `[${[c.head, ...c.attrs.map(([k, v]) => `${k}=${printValue(v)}`), ...c.children.map(flat)].join(' ')}]`
const printed = (text: string) => lowered(text).children.map(flat).join('\n')

describe('lowering the Markdown blocks of notes', () => {
  it('LANG-013: headings keep their level and where their words are', () => {
    const [h] = lowered('## A *b* ##\n').children
    expect(printNode(h ?? '')).toBe('[h level=2 "A " [em "b"]]')
    expect(typeof h !== 'string' && h?.at).toEqual({ from: 0, to: 11, body: { from: 3, to: 8 } })
    expect(printed('Setext\n---\n')).toBe('[h level=2 "Setext"]')
  })
  it('LANG-013: a quote drops its marks from the lines it holds', () => {
    expect(printed('> a\n> b\n')).toBe('[quote [p "a\n b"]]')
  })
  it('LANG-013: lists keep where they start and which tasks are done', () => {
    expect(printed('3. a\n4. b\n')).toBe('[ol start=3 [li [p "a"]] [li [p "b"]]]')
    expect(printed('- [x] a\n- [ ] b\n- c\n')).toBe(
      '[ul [li checked=true [p " a"]] [li checked=false [p " b"]] [li [p "c"]]]',
    )
  })
  it('LANG-013: fenced code keeps its language and options; indented code loses its indent', () => {
    expect(printed('```ts {1} x\nconst a\n```\n')).toBe('[pre lang="ts" meta="{1} x" "const a"]')
    expect(printed('    a\n     b\n')).toBe('[pre indented=true "a\n b"]')
  })
  it('LANG-013: a math block is eq, with where its TeX is', () => {
    const [eq] = lowered('$$\nx\n$$\n').children
    expect(printNode(eq ?? '')).toBe('[eq "x"]')
    expect(typeof eq !== 'string' && eq?.at?.body).toEqual({ from: 3, to: 4 })
  })
  it('LANG-013: a table has a header row, alignments, and every cell filled', () => {
    expect(printed('| a | b |\n| :-: | --: |\n| c | |\n')).toBe(
      '[table [tr head=true [th align=center "a"] [th align=right "b"]] [tr [td align=center "c"] [td align=right]]]',
    )
  })
  it('TBL-006: a pipe written `\\|` in a cell is a pipe in its code too, and TeX keeps `\\|`', () => {
    expect(printed('| `a \\| b` | $\\|x\\|$ |\n| - | - |\n')).toBe(
      '[table [tr head=true [th [code "a | b"]] [th [math "\\\\|x\\\\|"]]]]',
    )
  })
  it('LANG-013: rules, raw HTML, references and comments', () => {
    expect(printed('***\n\n<div>x</div>\n\n[a]: /b\n\n<!-- c -->\n')).toBe(
      '[hr]\n[raw format=html "<div>x</div>"]\n[raw format=reference "[a]: /b"]\n[raw format=comment "<!-- c -->"]',
    )
  })
  it('LANG-013: footnote definitions are fn with their label', () => {
    expect(printed('a[^n]\n\n[^n]: The *note*.\n')).toBe(
      '[p "a" [fnref label="n"]]\n[fn label="n" "The " [em "note"] "."]',
    )
  })

  it('LANG-013: the corpus lowers every code block, formula and footnote mark', () => {
    const read = parseMarkdownContent(
      readFileSync('packages/koma/src/core/notes/fixtures/corpus.md', 'utf8'),
    )
    const lezer = new Map<string, number>()
    const core = new Map<string, number>()
    const count = (counts: Map<string, number>, name: string) =>
      counts.set(name, (counts.get(name) ?? 0) + 1)
    read.tree.iterate({ enter: (n) => void count(lezer, n.name) })
    for (const block of read.blocks)
      walk(block, (n: Node) => {
        count(core, n.head)
        return undefined
      })
    const pairs = [
      ['pre', ['FencedCode', 'CodeBlock']],
      ['math', ['InlineMath']],
      ['eq', ['MathBlock']],
      ['fnref', ['FootnoteReference']],
      ['fn', ['FootnoteDefinition']],
      ['table', ['Table']],
      ['img', ['Image']],
    ] as const
    for (const [head, names] of pairs) {
      const expected = names.reduce((sum, name) => sum + (lezer.get(name) ?? 0), 0)
      expect([head, core.get(head) ?? 0]).toEqual([head, expected])
      expect(expected).toBeGreaterThan(0)
    }
  })
})
