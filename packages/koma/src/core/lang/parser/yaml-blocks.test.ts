import { expect, it } from 'vitest'
import { scanLines } from './lines'
import { yamlBlocks } from './yaml-blocks'

it('decodes document and page YAML independently and keeps exact source offsets', () => {
  const source =
    '===\r\nname: "Study"\r\n===\r\n+++\r\n---\r\nlayout: pair\r\nslots: {left: {x: 0%, y: 0%, w: 50%, h: 50%}}\r\n---\r\n[title: A]\r\n+++\r\n\r\n[title: B]\r\n'
  const blocks = yamlBlocks(source, scanLines(source).lines)
  expect(blocks.map((b) => b.of)).toEqual(['deck', 'page'])
  expect(blocks[0]?.parsed.entries?.[0]).toMatchObject({
    key: 'name',
    value: 'Study',
    line: 2,
    column: 1,
  })
  expect(blocks[1]?.parsed.entries?.map((entry) => [entry.key, entry.line])).toEqual([
    ['layout', 6],
    ['slots', 7],
  ])
  expect(blocks[1]?.parsed.source.endsWith('\r\n')).toBe(true)
})

it('reuses repeated scalar settings without sharing mutable maps or source positions', () => {
  const source =
    '+++\r\n---\r\nlayout: content\r\nskip: false\r\n---\r\n[title: A]\r\n+++\r\n---\r\nlayout: content\r\nskip: false\r\n---\r\n[title: B]\r\n'
  const blocks = yamlBlocks(source, scanLines(source).lines)
  expect(blocks).toHaveLength(2)
  expect(blocks.map((block) => block.parsed.entries?.map((entry) => entry.line))).toEqual([
    [3, 4],
    [9, 10],
  ])
  expect(blocks[0]?.parsed.entries?.[0]?.valueRange).toEqual(
    blocks[1]?.parsed.entries?.[0]?.valueRange,
  )
  blocks[0]?.parsed.values?.set('layout', 'changed')
  expect(blocks[1]?.parsed.values?.get('layout')).toBe('content')
})

it('keeps repeated malformed settings independent and reports each line', () => {
  // Closed but malformed YAML still yields two independent parser diagnostics.
  // An unclosed flow value instead stops at the next page boundary (LANG-003).
  const source =
    '+++\n---\nlayout: [bad, } ]\n---\n[title: A]\n+++\n---\nlayout: [bad, } ]\n---\n[title: B]\n'
  const blocks = yamlBlocks(source, scanLines(source).lines)
  expect(blocks).toHaveLength(2)
  expect(blocks.every((block) => block.parsed.problems.length > 0)).toBe(true)
  expect(blocks[0]?.parsed.problems[0]?.line).not.toBe(blocks[1]?.parsed.problems[0]?.line)
})
