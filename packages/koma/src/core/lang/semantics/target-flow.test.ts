import { expect, it } from 'vitest'
import { editText } from '../edit'
import { applyChange, readText } from '../text'
import { px, text } from '../tree'
import { sourceTargetsAt } from './target'

const source =
  '+++\n\n[col #flow-one custom="keep": Flow one]\n[col #free x=20% y=10% w=20%: Free]\n[col custom="anonymous": Flow two]\n[box #parent x=50% y=10% w=40% h=80%:\n  [col #nested: Nested]\n]\n'

it('LANG-016: nth counts all authored page-level split and free komas in source order', () => {
  const tree = readText(source).tree
  const found = sourceTargetsAt(tree, { page: 1, name: 'col' })
  expect(found.map((node) => text(node, 'id') ?? 'anonymous')).toEqual([
    'flow-one',
    'free',
    'anonymous',
  ])
  for (const [nth, id] of [
    [1, 'flow-one'],
    [2, 'free'],
    [3, undefined],
  ] as const)
    expect(
      sourceTargetsAt(tree, { page: 1, name: 'col', nth }).map((node) => text(node, 'id')),
    ).toEqual([id])
})

it('LANG-014: moving nth flow field edits its source tag and preserves every other source byte', () => {
  const result = editText(
    { text: source, version: 'current' },
    'current',
    { page: 1, name: 'col', nth: 1 },
    { attrs: { x: px(100) } },
  )
  expect(result.ok).toBe(true)
  if (!result.ok) return
  const output = applyChange(source, result.change)
  expect(output).toBe(
    source.replace('[col #flow-one custom="keep":', '[col #flow-one x=100px custom="keep":'),
  )
  expect(result.change.from).toBe(source.indexOf('col #flow-one'))
  expect(result.change.to).toBe(source.indexOf(': Flow one'))
  expect(
    sourceTargetsAt(readText(output).tree, { page: 1, name: 'col' }).map(
      (node) => text(node, 'id') ?? 'anonymous',
    ),
  ).toEqual(['flow-one', 'free', 'anonymous'])
})

it('LANG-016: without nth, mixed flow/free targets are ambiguous and never write', () => {
  expect(
    editText(
      { text: source, version: 'current' },
      'current',
      { page: 1, name: 'col' },
      { attrs: { x: px(100) } },
    ),
  ).toEqual({ ok: false, reason: 'ambiguous-target', count: 3 })
})

it('LANG-016: nested authored parents are excluded from page/nth targets but remain addressable by ID', () => {
  expect(sourceTargetsAt(readText(source).tree, { id: 'nested' })).toHaveLength(1)
  expect(sourceTargetsAt(readText(source).tree, { page: 1, name: 'col', nth: 4 })).toEqual([])
})

it('LANG-014: anonymous nth changes only that tag, without touching other free or nested names', () => {
  const result = editText(
    { text: source, version: 'current' },
    'current',
    { page: 1, name: 'col', nth: 3 },
    { attrs: { x: px(200) } },
  )
  expect(result.ok).toBe(true)
  if (result.ok)
    expect(applyChange(source, result.change)).toBe(
      source.replace('custom="anonymous":', 'x=200px custom="anonymous":'),
    )
})

it('LANG-016: generated row splits are transparent but authored body and nested split owners are boundaries', () => {
  const raw = `${source.replaceAll('col', 'row')}\n+++\n[main:\n  [row #inside-body: Nested]\n]\n`
  expect(
    sourceTargetsAt(readText(raw).tree, { page: 1, name: 'row' }).map(
      (node) => text(node, 'id') ?? 'anonymous',
    ),
  ).toEqual(['flow-one', 'free', 'anonymous'])
  expect(sourceTargetsAt(readText(raw).tree, { page: 2, name: 'row' })).toEqual([])
  expect(sourceTargetsAt(readText(raw).tree, { id: 'inside-body' })).toHaveLength(1)
})

it('LANG-016: ordinary named and anonymous flow/free boxes retain the same source-order rules', () => {
  const raw = source.replaceAll('col', 'box')
  expect(
    sourceTargetsAt(readText(raw).tree, { page: 1, name: 'box' }).map(
      (node) => text(node, 'id') ?? 'anonymous',
    ),
  ).toEqual(['flow-one', 'free', 'anonymous', 'parent'])
  for (const nth of [0, 5, -1])
    expect(sourceTargetsAt(readText(raw).tree, { page: 1, name: 'box', nth })).toEqual([])
})

it('LANG-016: stale versions refuse nth rebinding after source insertion or reorder', () => {
  expect(
    editText(
      { text: `[col: Added]\n${source}`, version: 'new' },
      'current',
      { page: 1, name: 'col', nth: 1 },
      { attrs: { x: px(100) } },
    ),
  ).toEqual({ ok: false, reason: 'stale' })
})
