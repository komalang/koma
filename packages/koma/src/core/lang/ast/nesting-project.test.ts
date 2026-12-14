import fc from 'fast-check'
import { expect, it } from 'vitest'
import * as written from '../text'
import { isElement, type Node, pct, walk } from '../tree'
import { direct, directText, readThrough, resolveCopy } from './read.test-util'

// Lines that open, nest, hold and close elements and groups, valid or not (LANG-006, LANG-027).
const pieces = [
  '===',
  'title: A',
  '+++',
  '---',
  '"""',
  '```',
  '$$',
  '[',
  ']',
  ']  ',
  '  Last]',
  '[main:',
  '[group:',
  '[group #g:',
  '[group',
  '[box #a .b x=5%:',
  '[box: open',
  '[line from=#a to=#b:',
  '[title: T]',
  '[group: held **text**]',
  '[group:]',
  '[main]',
  '[title Koma]',
  '  [box: nested]',
  '  ]',
  '  label',
  'text **b** $x$',
  'ref[^1]',
  '[^1]: foot',
  '; note',
  '',
  '\t',
  '😀é',
]

const elements = (root: Node) => {
  const found: Node[] = []
  walk(root, (n) => {
    if (isElement(n) && n.src) found.push(n)
    return undefined
  })
  return found
}

const same = (source: string) => {
  const result = readThrough(source)
  const expected = direct(source)
  expect(result.written).toEqual(expected)
  expect(resolveCopy(result)).toEqual(directText(source))
  // Each page starts, and its body starts, where the Koma AST page does (LANG-003, LANG-020).
  for (const { syntax, written: page } of result.pages) {
    expect(page.src?.from).toBe(syntax.position.start.offset)
    expect(page.src?.body.from).toBe(syntax.body.start.offset)
    expect(page.src?.head.to).toBe(syntax.boundary?.end.offset ?? syntax.position.start.offset)
  }
  // Each element's write-back is the same whichever way its nesting was found.
  const want = elements(expected.tree)
  const got = elements(result.written.tree)
  expect(got.length).toBe(want.length)
  got.forEach((node, k) => {
    const other = want[k] as Node
    expect(written.setAttrs(source, node, { x: pct(7) })).toEqual(
      written.setAttrs(source, other, { x: pct(7) }),
    )
    // Each element keeps its own list of the groups it is written in.
    if (node.groups)
      for (const peer of got) if (peer !== node) expect(peer.groups).not.toBe(node.groups)
  })
}

it('LANG-008 LANG-013 LANG-014 LANG-027 takes element nesting from the Koma AST exactly as the scanner nests it', () => {
  fc.assert(
    fc.property(
      fc.array(fc.constantFrom(...pieces), { maxLength: 30 }),
      fc.constantFrom('\n', '\r\n', '\r'),
      fc.boolean(),
      (parts, newline, bom) => same(`${bom ? '﻿' : ''}${parts.join(newline)}${newline}`),
    ),
    { numRuns: 1500, seed: 20261120 },
  )
})

// Nested elements and groups at their indent; deleting lines leaves them unclosed, colonless or
// stray (LANG-006, LANG-027).
const tags = [
  '[group:',
  '[group #g:',
  '[group',
  '[box #a x=5%:',
  '[col:',
  '[box',
  '[code language=js:',
  '[box x=1',
]
const leaves = [
  '[box: leaf]',
  '[group: held **t**]',
  '[group:]',
  'text $x$',
  '',
  '"""',
  '```',
  '$$',
  '; note',
  '  y=2: continued]',
  '[^1]: foot',
  // A first notes line that sums times is offered a move into the page settings (LANG-029).
  '0:59 + 0:04 = 1:03',
]
type Tree = string | { tag: string; children: Tree[]; inline: boolean }
const { node: tree } = fc.letrec<{ node: Tree }>((t) => ({
  node: fc.oneof(
    { depthSize: 'small' },
    fc.constantFrom(...leaves),
    fc.record({
      tag: fc.constantFrom(...tags),
      children: fc.array(t('node'), { maxLength: 4 }),
      inline: fc.boolean(),
    }),
  ),
}))
const linesOf = (node: Tree, indent: string): string[] => {
  if (typeof node === 'string') return [indent + node]
  const inner = node.children.flatMap((child) => linesOf(child, `${indent}  `))
  const last = inner.at(-1)
  if (node.inline && last?.trim()) return [indent + node.tag, ...inner.slice(0, -1), `${last}]`]
  return [indent + node.tag, ...inner, `${indent}]`]
}

it('LANG-002 LANG-003 LANG-006 LANG-008 LANG-013 LANG-020 LANG-027 LANG-029 takes nested groups, body text and broken nesting from the Koma AST', () => {
  fc.assert(
    fc.property(
      fc.boolean(),
      fc.array(fc.array(tree, { maxLength: 3 }), { minLength: 1, maxLength: 3 }),
      fc.array(fc.nat(), { maxLength: 3 }),
      fc.constantFrom('\n', '\r\n', '\r'),
      fc.boolean(),
      (yaml, pages, deletions, newline, bom) => {
        // Settings, valid or not, are read as YAML around the body lines (LANG-002, LANG-020).
        const deck = yaml
          ? ['===', 'title: A', 'css: |', '  .a { color: red; }', 'paginate: maybe', '===']
          : []
        // A page's notes may open with a time sum, offered a move into its settings (LANG-029).
        const notes = ['"""', '0:59 + 0:04 = 1:03', '"""']
        const settings = yaml
          ? ['---', 'layout: content', 'skip: 3', '---', ...notes]
          : ['', ...notes]
        const lines = [
          ...deck,
          ...pages.flatMap((page, k) => [
            ...(k ? ['+++', ...settings] : []),
            ...page.flatMap((node) => linesOf(node, '')),
          ]),
        ]
        for (const at of deletions) if (lines.length) lines.splice(at % lines.length, 1)
        same(`${bom ? '﻿' : ''}${lines.join(newline)}${newline}`)
      },
    ),
    { numRuns: 1500, seed: 20261120 },
  )
})
