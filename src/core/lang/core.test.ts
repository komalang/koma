import { describe, expect, it } from 'vitest'
import { check, printNode } from './core'
import { node, pathAt, pct, walk, word } from './tree'

const page = (...children: ReturnType<typeof node>[]) =>
  node('container', [], [node('container', [['role', word('page')]], children)])

describe('the core tree', () => {
  it('LANG-013: the dump writes short text on one line and breaks boxes with children', () => {
    const tree = page(node('container', [], [node('p', [], ['Hi'])]))
    expect(printNode(tree)).toBe(
      '[container\n  [container role=page\n    [container\n      [p "Hi"]]]]',
    )
    const note = node('container', [['x', pct(62)]], [node('p', [], ['say "one" \\ two'])])
    expect(printNode(note)).toBe('[container x=62%\n  [p "say \\"one\\" \\\\ two"]]')
  })

  it('LANG-013: the shape check finds misplaced children, duplicate ids and mixed free boxes', () => {
    const tree = node(
      'container',
      [],
      [
        node(
          'container',
          [['role', word('page')]],
          [
            node('container', [['id', word('a')]], [node('p', [], ['x']), node('container')]),
            node('container', [['id', word('a')]], [node('li', [], ['y'])]),
          ],
        ),
        node('p', [], ['loose']),
      ],
    )
    expect(check(tree).map((f) => f.code)).toEqual([
      'not-a-page',
      'mixed-free-box',
      'mixed-free-box',
      'duplicate-id',
      'misplaced-child',
    ])
  })

  it('LANG-013: unknown heads are kept and reported', () => {
    const tree = page(node('container', [['future', word('yes')]], [node('chart', [], ['x'])]))
    expect(check(tree).map((f) => f.code)).toEqual(['unknown-head'])
    expect(printNode(tree)).toContain('[chart "x"]')
  })

  it('LANG-013: the shape check takes what drawing needs beyond plain text', () => {
    const tree = page(
      node(
        'container',
        [],
        [
          node('hr'),
          node(
            'p',
            [],
            [
              'A note',
              node('fnref', [['label', word('1')]]),
              node('raw', [['format', word('html')]], ['<b>b</b>']),
              node('img', [['src', word('i.png')]]),
            ],
          ),
          node('fn', [['label', word('1')]], [node('p', [], ['The note.'])]),
          node('figure', [], [node('img', [['src', word('w.png')]]), node('p', [], ['Fig. 1'])]),
          node('div', [['name', word('unknown')]], [node('p', [], ['kept'])]),
          node(
            'table',
            [],
            [node('tr', [], [node('th', [], ['A'])]), node('tr', [], [node('td', [], ['a'])])],
          ),
          node('raw', [['format', word('html')]], ['<div>block</div>']),
        ],
      ),
    )
    expect(check(tree)).toEqual([])
  })
})

describe('walking the tree', () => {
  const tree = node(
    'container',
    [],
    [node('p', [], ['a', node('em', [], ['b'])]), node('ul', [], [node('li', [], ['c'])])],
  )
  it('LANG-013: walk visits nodes in order and can skip children', () => {
    const seen: string[] = []
    walk(tree, (n) => {
      seen.push(n.head)
      return n.head === 'ul' ? false : undefined
    })
    expect(seen).toEqual(['container', 'p', 'em', 'ul'])
  })

  it('LANG-013: pathAt finds the nodes holding an offset, innermost first; ranges are not printed', () => {
    const at = (from: number, to: number) => ({ from, to })
    const em = { ...node('em', [], ['b']), at: at(4, 9) }
    const p = { ...node('p', [], ['a ', em]), at: at(0, 9) }
    const root = node('container', [], [p, { ...node('p', [], ['c']), at: at(11, 12) }])
    expect(pathAt(root, 5).map((n) => n.head)).toEqual(['em', 'p'])
    expect(pathAt(root, 11).map((n) => n.head)).toEqual(['p'])
    expect(printNode(root)).not.toContain('at')
  })
})
