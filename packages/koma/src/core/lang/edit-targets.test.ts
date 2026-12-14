// The attribute writer behind the Properties panel and MCP `setAttributes` (LANG-014): which
// element a target names, and what a written value keeps. Formerly driven through `koma set`.
import { expect, it } from 'vitest'
import { editText } from './edit'
import { applyChange, readWritten } from './text'
import { text, type Value, walk } from './tree'

const px = (n: number): Value => ({ type: 'length', n, unit: 'px' })
const write = (
  source: string,
  target: Parameters<typeof editText>[2],
  attrs: Record<string, Value | null>,
) => editText({ text: source, version: 'v' }, 'v', target, { attrs })

it('LANG-014: mixed generated split flow and free names refuse ambiguity', () => {
  const source = '+++\n\n[col #flow custom="keep": Flow]\n[col #free x=20% y=10%: Free]\n'
  expect(write(source, { page: 1, name: 'col' }, { x: px(100) })).toMatchObject({
    ok: false,
    reason: 'ambiguous-target',
  })
})

it('LANG-014: a unique page-owned flow split name is written in its own tag only', () => {
  const source =
    '+++\n\n[col #flow custom="keep": Flow]\n[box #parent x=50% y=10% w=40% h=80%:\n  [col #nested custom="keep-nested": Nested]\n]\n'
  const done = write(source, { page: 1, name: 'col' }, { x: px(100) })
  expect(done.ok && applyChange(source, done.change)).toBe(
    source.replace('custom="keep":', 'x=100px custom="keep":'),
  )
})

it('LANG-014: explicit nested IDs remain writable without counting them as page-level names', () => {
  const source =
    '+++\n\n[col #flow: Flow]\n[box #parent x=50% y=10% w=40% h=80%:\n  [col #nested custom="keep": Nested]\n]\n'
  const done = write(source, { id: 'nested' }, { x: px(100) })
  expect(done.ok && applyChange(source, done.change)).toBe(
    source.replace('[col #nested custom="keep":', '[col #nested x=100px custom="keep":'),
  )
})

it('LANG-014: an empty page name target refuses with no-target', () => {
  const source = '+++\n\n[main:\n  [col #nested: Nested]\n]\n'
  expect(write(source, { page: 1, name: 'col' }, { x: px(100) })).toEqual({
    ok: false,
    reason: 'no-target',
  })
})

const ORIGINAL =
  '﻿// before\r\n[box #old .keep toString="untouched words" constructor=extension custom="a #id .class": Original [link](https://example.invalid) and **words**.]\r\n; after\r\n'

const literal = (key: string, value: string) => {
  const done = write(ORIGINAL, { id: 'old' }, { [key]: { type: 'string', value } })
  if (!done.ok) throw new Error(done.reason)
  return applyChange(ORIGINAL, done.change)
}

it('LANG-014: literal ID/class words preserve unknown metadata and original content', () => {
  for (const key of ['id', 'class'])
    for (const value of ['hello world', '123', '10px', 'x=y z=1', 'a"b', '日本 語', 'line\nword']) {
      const source = literal(key, value)
      let attrs: Record<string, string | undefined> = {}
      walk(readWritten(source).tree, (node) => {
        if (node.src && text(node, 'role') !== 'page')
          attrs = Object.fromEntries(
            [key, 'toString', 'constructor', 'custom', 'z'].map((key) => [key, text(node, key)]),
          )
      })
      expect(attrs).toEqual({
        [key]: value,
        toString: 'untouched words',
        constructor: 'extension',
        custom: 'a #id .class',
        z: undefined,
      })
      expect(source).toContain(
        ': Original [link](https://example.invalid) and **words**.]\r\n; after\r\n',
      )
      expect(source.startsWith('﻿// before\r\n')).toBe(true)
    }
})

it('LANG-014: quoted brackets do not create elements or alter payload', () => {
  for (const key of ['id', 'class']) {
    const source = literal(key, 'a] [box #other:')
    let count = 0
    walk(readWritten(source).tree, (node) => {
      if (node.src?.kind === 'element') count++
    })
    expect(count).toBe(1)
    expect(source).toContain(': Original [link](https://example.invalid) and **words**.]')
  }
})
