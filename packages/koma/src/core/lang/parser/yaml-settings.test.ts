import { expect, it } from 'vitest'
import { parseYamlSettings } from './yaml-settings'

it('reads YAML Core scalars and nested mappings without rewriting comments or CRLF', () => {
  const source =
    '# keep\r\nactive: true\r\ncount: 0x2a\r\nmissing: null\r\nquoted: "true"\r\ntags:\r\n  theorem: { extends: box }\r\n'
  const result = parseYamlSettings(source, 4)
  expect(result.source).toBe(source)
  expect(result.problems).toEqual([])
  expect(result.values?.get('active')).toBe(true)
  expect(result.values?.get('count')).toBe(42)
  expect(result.values?.get('missing')).toBeNull()
  expect(result.values?.get('quoted')).toBe('true')
  const tags = result.values?.get('tags') as Map<string, Map<string, string>> | undefined
  expect(tags?.get('theorem')?.get('extends')).toBe('box')
})

it('supports bounded aliases while rejecting cyclic settings', () => {
  const valid = parseYamlSettings('a: &a [1, 2]\nb: *a\n')
  expect(valid.problems).toEqual([])
  expect(valid.values?.get('b')).toEqual([1, 2])
  const cyclic = parseYamlSettings('a: &a [*a]\n')
  expect(cyclic.values).toBeUndefined()
  expect(cyclic.problems.length).toBeGreaterThan(0)
})

it('reports top-level source positions and typed values while preserving CRLF', () => {
  const source =
    '# retained\r\nname: "Study"\r\nvisible: TRUE\r\ncount: 12\r\ntags: {theorem: {extends: box}}\r\n'
  const read = parseYamlSettings(source, 5)
  expect(read.source).toBe(source)
  expect(read.entries?.map(({ key, line, value }) => [key, line, value])).toEqual([
    ['name', 6, 'Study'],
    ['visible', 7, true],
    ['count', 8, 12],
    ['tags', 9, new Map([['theorem', new Map([['extends', 'box']])]])],
  ])
})

it('rejects duplicate keys, unknown tags and non-mapping roots as data', () => {
  for (const source of [
    'a: 1\na: 2\n',
    'a: !unsafe hi\n',
    '[one, two]\n',
    '%YAML 1.1\n---\nactive: on\n',
  ]) {
    const result = parseYamlSettings(source)
    expect(result.source).toBe(source)
    expect(result.values).toBeUndefined()
    expect(result.problems.length).toBeGreaterThan(0)
  }
})
