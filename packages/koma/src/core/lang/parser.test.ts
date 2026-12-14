import { expect, it } from 'vitest'
import { type AstChild, type AstElement, walkAst } from './ast/tree'
import { parseKoma } from './parser'

const elements = (nodes: readonly AstChild[]): AstElement[] =>
  nodes.flatMap((node) =>
    node.type === 'element'
      ? [node, ...elements(node.children)]
      : node.type === 'page'
        ? elements(node.children)
        : [],
  )

it('preserves authored elements, token order and duplicate attributes as source ranges', () => {
  const source = '\ufeff[box #one .a x="1%" x=2%:\r\n  [title: 😀e\u0301]\r\n]\r\n'
  const tree = parseKoma(source)
  expect(JSON.parse(JSON.stringify(tree))).toEqual(tree)
  const [outer, inner] = elements(tree.children)
  expect(outer?.tagName).toBe('box')
  expect(inner?.tagName).toBe('title')
  expect(source.slice(outer?.position.start.offset, outer?.position.end.offset)).toBe(
    '[box #one .a x="1%" x=2%:\r\n  [title: 😀e\u0301]\r\n]',
  )
  const tag = outer?.children.find((child) => child.type === 'elementTag')
  expect(tag?.type === 'elementTag' && tag.children.map((token) => token.value)).toEqual([
    'box',
    '#one',
    '.a',
    'x="1%"',
    'x=2%',
  ])
  if (tag?.type !== 'elementTag') throw Error('Missing tag')
  for (const token of tag.children)
    expect(source.slice(token.position.start.offset, token.position.end.offset)).toBe(token.value)
  expect(inner?.position.start.line).toBe(2)
  expect(inner?.position.start.column).toBe(3)
})

it('LANG-004 keeps raw attribute values, duplicate names and exact UTF-16 ranges', () => {
  const source = '\ufeff[box#図.強調 rtl x="40%" x=20% title="a=b [😀]": text]\r\n'
  const element = elements(parseKoma(source).children)[0]
  const tag = element?.children.find((child) => child.type === 'elementTag')
  if (tag?.type !== 'elementTag') throw Error('Missing tag')
  expect(tag.children.map((token) => token.kind)).toEqual([
    'selector',
    'bareWord',
    'attributeAssignment',
    'attributeAssignment',
    'attributeAssignment',
  ])
  const attributes = tag.children.filter((token) => token.kind === 'attributeAssignment')
  expect(
    attributes.map(({ value, separator }) => [
      value.slice(0, separator),
      value.slice(separator + 1),
    ]),
  ).toEqual([
    ['x', '"40%"'],
    ['x', '20%'],
    ['title', '"a=b [😀]"'],
  ])
  for (const attribute of attributes) {
    const start = attribute.position.start.offset
    const end = attribute.position.end.offset
    const separator = start + attribute.separator
    expect(source[separator]).toBe('=')
    expect(source.slice(start, separator)).toBe(attribute.value.slice(0, attribute.separator))
    expect(source.slice(separator + 1, end)).toBe(attribute.value.slice(attribute.separator + 1))
  }
  expect(JSON.parse(JSON.stringify(parseKoma(source)))).toEqual(parseKoma(source))
})

it('LANG-004 exposes even invalid attribute values without interpreting or dropping them', () => {
  const source = '[box x="not a length" x=12px: content]'
  const tag = elements(parseKoma(source).children)[0]?.children.find(
    (child) => child.type === 'elementTag',
  )
  if (tag?.type !== 'elementTag') throw Error('Missing tag')
  expect(
    tag.children
      .filter((token) => token.kind === 'attributeAssignment')
      .map((t) => t.value.slice(t.separator + 1)),
  ).toEqual(['"not a length"', '12px'])
})

it('retains unfinished and unknown syntax as positioned source lines', () => {
  const source = '===\nfuture: [unfinished\n===\n[unknown: Text]\n[box:\nunterminated\n'
  const tree = parseKoma(source)
  const lines = Array.from(walkAst(tree)).filter((node) => node.type === 'sourceLine')
  expect(lines.some((line) => line.value.includes('future: [unfinished'))).toBe(true)
  expect(lines.some((line) => line.finding === 'unclosed-element')).toBe(true)
  for (const line of lines)
    expect(source.slice(line.position.start.offset, line.position.end.offset)).toBe(line.value)
})

it('never assigns a child a range outside its authored parent', () => {
  const source = '[box:\n  [main:\n    A\n  ]\n]\n+++\n\n[title: B]\n'
  const tree = parseKoma(source)
  const check = (node: {
    position: { start: { offset: number }; end: { offset: number } }
    children?: readonly unknown[]
  }) => {
    for (const child of node.children ?? []) {
      const item = child as typeof node
      expect(item.position.start.offset).toBeGreaterThanOrEqual(node.position.start.offset)
      expect(item.position.end.offset).toBeLessThanOrEqual(node.position.end.offset)
      check(item)
    }
  }
  check(tree)
  expect(elements(tree.children).map((element) => element.tagName)).toEqual([
    'box',
    'main',
    'title',
  ])
})

it('keeps unist positions, literal slices and JSON round trips for varied incomplete input', async () => {
  const fc = await import('fast-check')
  const arbitrary = fc
    .array(
      fc.constantFrom(
        '[',
        ']',
        ':',
        '#',
        '=',
        '\n',
        '\r',
        ' ',
        '😀',
        'x',
        '\t',
        '"',
        '\\',
        '-',
        '*',
      ),
      { maxLength: 90 },
    )
    .map((parts) => parts.join(''))
  fc.assert(
    fc.property(arbitrary, (source) => {
      const tree = parseKoma(source)
      expect(JSON.parse(JSON.stringify(tree))).toEqual(tree)
      const visit = (node: {
        position: { start: { offset: number }; end: { offset: number } }
        value?: unknown
        children?: readonly unknown[]
      }) => {
        const { start, end } = node.position
        expect(start.offset).toBeGreaterThanOrEqual(0)
        expect(end.offset).toBeGreaterThanOrEqual(start.offset)
        expect(end.offset).toBeLessThanOrEqual(source.length)
        if (typeof node.value === 'string')
          expect(source.slice(start.offset, end.offset)).toBe(node.value)
        for (const child of node.children ?? []) {
          const item = child as typeof node
          expect(item.position.start.offset).toBeGreaterThanOrEqual(start.offset)
          expect(item.position.end.offset).toBeLessThanOrEqual(end.offset)
          visit(item)
        }
      }
      visit(tree)
    }),
    { numRuns: 5000, seed: 20261106 },
  )
})

it('keeps ranges within the input for bundled example documents', async () => {
  const { readdir, readFile } = await import('node:fs/promises')
  const files = async (directory: string): Promise<string[]> => {
    const entries = await readdir(directory, { withFileTypes: true })
    return (
      await Promise.all(
        entries.map(async (entry) => {
          const path = `${directory}/${entry.name}`
          return entry.isDirectory()
            ? files(path)
            : entry.isFile() && path.endsWith('.koma')
              ? [path]
              : []
        }),
      )
    ).flat()
  }
  for (const file of await files('examples')) {
    const source = await readFile(file, 'utf8')
    const tree = parseKoma(source)
    for (const element of elements(tree.children)) {
      expect(element.position.start.offset, file).toBeGreaterThanOrEqual(0)
      expect(element.position.end.offset, file).toBeLessThanOrEqual(source.length)
      expect(source[element.position.start.offset], file).toBe('[')
      expect(source[element.position.end.offset - 1], file).toBe(']')
    }
  }
})

it('recognizes the same authored element starts as the existing written reader in bundled examples', async () => {
  const { readdir, readFile } = await import('node:fs/promises')
  const { readWritten } = await import('./text')
  const { isElement, walk } = await import('./tree')
  const files = async (directory: string): Promise<string[]> =>
    (
      await Promise.all(
        (
          await readdir(directory, { withFileTypes: true })
        ).map(async (entry) => {
          const path = `${directory}/${entry.name}`
          return entry.isDirectory()
            ? files(path)
            : entry.isFile() && path.endsWith('.koma')
              ? [path]
              : []
        }),
      )
    ).flat()
  for (const file of await files('examples')) {
    const source = await readFile(file, 'utf8')
    const oldStarts: number[] = []
    walk(readWritten(source).tree, (node) => {
      if (isElement(node)) oldStarts.push(node.src.from)
      // A figure's [image] is read into the figure, where it is written kept (LANG-034).
      if (isElement(node) && node.picture) oldStarts.push(node.picture.from)
      return undefined
    })
    const newStarts = elements(parseKoma(source).children).map((node) => node.position.start.offset)
    expect(
      newStarts.sort((a, b) => a - b),
      file,
    ).toEqual(oldStarts.sort((a, b) => a - b))
  }
})
