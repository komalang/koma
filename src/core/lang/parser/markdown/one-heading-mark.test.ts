import { describe, expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../../format'
import { readText } from '../../text'
import { attr, type Node, nodes } from '../../tree'

const levelOf = (h: Node) => {
  const level = attr(h, 'level')
  return level?.type === 'number' ? level.n : undefined
}

/** Every heading of the tree, with its written level. */
const headings = (n: Node): string[] =>
  nodes(n).flatMap((c) => [
    ...(c.head === 'h' ? [`${levelOf(c)} ${c.children.join('')}`] : []),
    ...headings(c),
  ])

const deep = (src: string) => readText(src).findings.filter((f) => f.code === 'deep-heading')

describe('one heading mark (LANG-011, LANG-017)', () => {
  it('LANG-011: ## to ###### are read as headings, in running text and inside elements', () => {
    const { tree } = readText('+++\n# One\n\n## Two\n\n###### Six\n\n[box:\n  ### Three\n]\n')
    expect(headings(tree)).toEqual(['1 One', '2 Two', '6 Six', '3 Three'])
  })

  it('LANG-011: a heading written with two marks or more is a note, with one fix to #', () => {
    const src = '[title: Plan]\n# Fine\n\n## Two\nText.\n\n[box:\n  > ### Quoted\n]\n'
    const found = deep(src)
    expect(
      found.map((f) => [f.level, f.detail, f.line, src.slice(f.range?.from, f.range?.to)]),
    ).toEqual([
      ['note', '##', 4, '##'],
      ['note', '###', 8, '###'],
    ])
    for (const f of found) expect(f.fix).toEqual({ ...f.range, insert: '#' })
    // A note only informs: nothing else is said of a page written with `#`.
    expect(readText('[title: Plan]\n[main:\n  # Fine\n  Text.\n]\n').findings).toEqual([])
  })

  it('LANG-011: the fix, applied only when chosen, writes # and keeps every other character', () => {
    const src = '﻿## Two ##\r\nText.\r\n\r\n[box:\r\n  #### Four\r\n]\r\n'
    let fixed = src
    for (const f of deep(src).reverse())
      if (f.fix) fixed = fixed.slice(0, f.fix.from) + f.fix.insert + fixed.slice(f.fix.to)
    expect(fixed).toBe('﻿# Two ##\r\nText.\r\n\r\n[box:\r\n  # Four\r\n]\r\n')
    expect(deep(fixed)).toEqual([])
  })

  it('LANG-011: formatting keeps the marks as written', () => {
    const src = '+++\n## Two\nText.\n\n[box:\n  ### Three\n  More.\n]\n'
    const formatted = applyChanges(src, formatKoma(src).changes)
    expect(formatted).toContain('## Two\n')
    expect(formatted).toContain('  ### Three\n')
  })

  it('LANG-011: headings in code, math and presenter notes are not said', () => {
    expect(deep('[box:\n  ```\n  ## code\n  ```\n]\n')).toEqual([])
    expect(deep('[title: A]\n\n"""\n## In the notes\n"""\n')).toEqual([])
  })
})
