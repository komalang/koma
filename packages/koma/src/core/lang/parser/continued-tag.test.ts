import { expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../format'
import { parseKoma } from '../parser'
import { readWritten, relocateWritten, setAttrs } from '../text'
import { tokenize } from '../tokens'
import { pct, walk } from '../tree'
import { scanLines } from './lines'

const source =
  '\ufeff[box #outer:\r\n  [box #sample\r\n    x=4% w=22%\r\n    future="a: ]"\r\n    : caption\r\n  ]\r\n]\r\n'

it('LANG-004 LANG-005: continued attributes keep their physical positions, body and spelling', () => {
  const scan = scanLines(source).lines
  expect(scan.slice(1, 5).map(({ kind }) => kind)).toEqual([
    'open',
    'attribute-line',
    'attribute-line',
    'attribute-line',
  ])
  const prefix = parseKoma(source).children[0]
  if (prefix?.type !== 'page') throw new Error('Expected the page')
  const outer = prefix.children[0]
  if (outer?.type !== 'element') throw new Error('Expected the enclosing element')
  const inner = outer.children.find((node) => node.type === 'element')
  const tag = inner?.children[0]
  if (tag?.type !== 'elementTag') throw new Error('Expected the continued tag')
  expect(tag.children[2]?.position.start).toMatchObject({ line: 3, column: 5 })
  expect(
    source.slice(tag.children[4]?.position.start.offset, tag.children[4]?.position.end.offset),
  ).toBe('future="a: ]"')
  let element: Parameters<typeof setAttrs>[1] | undefined
  walk(readWritten(source).tree, (node) => {
    if (node.src?.head.from === source.indexOf('box #sample')) element = node
  })
  if (!element?.src) throw new Error('Expected the continued element in the written tree')
  expect(source.slice(element.src.body.from, element.src.body.to)).toBe('caption\r')
  const change = setAttrs(source, element, { x: pct(8) })
  expect(change && applyChanges(source, [change])).toBe(source.replace('x=4%', 'x=8%'))
  expect(tokenize(source).some((token) => source.slice(token.from, token.to) === 'future')).toBe(
    true,
  )
})

it('LANG-005: formatting keeps a continued tag, one attribute per line and a separate colon', () => {
  const result = applyChanges(source, formatKoma(source).changes)
  expect(result).toContain('    x=4%\r\n    w=22%\r\n')
  expect(result).toContain('    future="a: ]"\r\n    :\r\n    caption\r\n')
  expect(formatKoma(result).changes).toEqual([])
  expect(result.startsWith('\ufeff')).toBe(true)
})

it('LANG-006: a missing colon does not expose a half-written tag as slide text', () => {
  const written = '[box\n  x=4%\n  Held caption\n]\n\n[Guide](https://example.invalid/)\n'
  const diagnostic = readWritten(written).findings.find(({ code }) => code === 'missing-colon')
  expect(diagnostic?.fix?.from).toBe(written.indexOf('\n', written.indexOf('x=4%')))
  expect(scanLines(written).lines[5]?.kind).toBe('text')
})

it('LANG-004 LANG-005: moving into a container carries the continuation indent', () => {
  const input = '[box #sample\n  x=4%:\n  Caption\n]\n'
  const moved = relocateWritten(input, 0, input.length - 1, 1)
  expect(moved).toBe('  [box #sample\n    x=4%:\n    Caption\n  ]')
})

it('LANG-005: a quoted value is one physical line', () => {
  const written = '[box\n  custom="first\n  second"\n  :\n  Caption\n]\n'
  expect(scanLines(written).lines.some(({ kind }) => kind === 'attribute-line')).toBe(false)
})

it('LANG-004 LANG-005: the final attribute and inline closer can share a nested line', () => {
  const written = '[box #outer:\n  [box #sample\n    x=4%: **caption**]\n]\n'
  const scan = scanLines(written).lines
  expect(scan.slice(0, 4).map(({ kind }) => kind)).toEqual(['open', 'open', 'close', 'close'])
  const { findings, tree } = readWritten(written)
  expect(findings).toEqual([])
  walk(tree, (node) => {
    if (node.src?.from !== written.indexOf('[box #sample')) return
    expect(written.slice(node.src.body.from, node.src.body.to)).toBe('**caption**')
    const change = setAttrs(written, node, { x: pct(9) })
    expect(change && applyChanges(written, [change])).toBe(written.replace('x=4%', 'x=9%'))
  })
  const formatted = applyChanges(written, formatKoma(written).changes)
  expect(formatted).toBe(
    '[box #outer:\n  [box\n    #sample\n    x=4%\n    :\n    **caption**\n  ]\n]\n',
  )
  expect(formatKoma(formatted).changes).toEqual([])
  expect(
    tokenize(written).filter((token) => written.slice(token.from, token.to) === ']'),
  ).toHaveLength(2)
})

it('LANG-005: a bad continued attribute points to its token, not the opener', () => {
  const written = '\ufeff[box #outer:\r\n  [box #sample\r\n    x=4: caption]\r\n]\r\n'
  const from = written.indexOf('x=4')
  expect(readWritten(written).findings).toContainEqual({
    level: 'warning',
    code: 'missing-unit',
    line: 3,
    detail: 'x',
    range: { from, to: from + 3 },
  })
})

it('LANG-005 LANG-014: changing nested continued attributes preserves lone CR line endings', () => {
  const written = '\ufeff[box #outer:\r  [box #sample\r    x=4% w=22%:\r    Caption\r  ]\r]\r'
  let node: Parameters<typeof setAttrs>[1] | undefined
  walk(readWritten(written).tree, (element) => {
    if (element.src?.from === written.indexOf('[box #sample')) node = element
  })
  if (!node) throw new Error('Expected the nested element')
  const change = setAttrs(written, node, { x: pct(9) })
  expect(change && applyChanges(written, [change])).toBe(written.replace('x=4%', 'x=9%'))
})

it('LANG-005 LANG-014: changing a continued attribute on the first line preserves the BOM', () => {
  const written = '\ufeff[box #sample\n  x=4%:\n  Caption\n]\n'
  let node: Parameters<typeof setAttrs>[1] | undefined
  walk(readWritten(written).tree, (element) => {
    if (element.src?.from === 1) node = element
  })
  if (!node) throw new Error('Expected the element after the BOM')
  const change = setAttrs(written, node, { x: pct(9) })
  expect(change && applyChanges(written, [change])).toBe(written.replace('x=4%', 'x=9%'))
})

it('LANG-005: an empty body can close directly after the last continued attribute', () => {
  const written = '[box #sample\n  x=4%:]\n'
  const { findings, tree } = readWritten(written)
  expect(findings).toEqual([])
  let node: Parameters<typeof setAttrs>[1] | undefined
  walk(tree, (element) => {
    if (element.src?.from === 0) node = element
  })
  if (!node?.src) throw new Error('Expected the empty element')
  expect(node.src.body.from).toBe(written.indexOf(']'))
  expect(node.src.body.to).toBe(node.src.body.from)
  const change = setAttrs(written, node, { x: pct(9) })
  expect(change && applyChanges(written, [change])).toBe(written.replace('x=4%', 'x=9%'))
})
