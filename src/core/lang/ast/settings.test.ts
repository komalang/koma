import { expect, it } from 'vitest'
import { parseKoma, parseWithDiagnostics } from '../parser'
import { walkAst } from './tree'

it('LANG-002 LANG-020 LANG-021 retains complete authored settings and exact body ranges', () => {
  const source =
    '﻿===\r\ntitle: "😀é" # comment\r\nfuture: [a, b]\r\n===\r\n+++\r\n---\r\nlayout: content\r\nskip: false\r\n---\r\n[main: Text]\r\n'
  const tree = parseKoma(source)
  const settings = Array.from(walkAst(tree)).filter((node) => node.type === 'settings')
  expect(settings.map((node) => node.scope)).toEqual(['document', 'page'])
  expect(
    settings.map((node) => source.slice(node.body.start.offset, node.body.end.offset)),
  ).toEqual(['title: "😀é" # comment\r\nfuture: [a, b]\r\n', 'layout: content\r\nskip: false\r\n'])
  for (const block of settings) {
    expect(source.slice(block.position.start.offset, block.position.end.offset)).toMatch(
      /^\ufeff?(===|---)/,
    )
    for (const line of block.children)
      expect(source.slice(line.position.start.offset, line.position.end.offset)).toBe(line.value)
  }
  expect(JSON.parse(JSON.stringify(tree))).toEqual(tree)
})

it('LANG-021 positions duplicate YAML diagnostics without applying or rewriting invalid settings', () => {
  const source = '===\r\ntitle: 😀\r\ntitle: second\r\n===\r\n[main: Kept]\r\n'
  const result = parseWithDiagnostics(source)
  expect(result.diagnostics).toContainEqual(
    expect.objectContaining({
      code: 'duplicate-setting',
      position: {
        start: { line: 3, column: 1, offset: source.indexOf('title: second') },
        end: { line: 3, column: 1, offset: source.indexOf('title: second') },
      },
    }),
  )
  expect(result.tree).toEqual(parseKoma(source))
  expect(JSON.parse(JSON.stringify(result))).toEqual(result)
})

it('LANG-020 keeps incomplete settings open up to the next +++ and recovers there', () => {
  // An unclosed --- is never cut short by a line that looks like an element.
  const source = '+++\n---\nlayout: "unfinished\n[main: 😀]\n+++\n\n[title: Next]\n'
  const result = parseWithDiagnostics(source)
  expect(result.diagnostics.some((problem) => problem.code === 'unclosed-settings')).toBe(true)
  expect(
    Array.from(walkAst(result.tree))
      .filter((node) => node.type === 'element')
      .map((node) => node.tagName),
  ).toEqual(['title'])
})

it('LANG-020 reads comment-first YAML as settings without guessing from the next line', () => {
  const source = '+++\n---\n# comment\nlayout: content\n---\n[main: Kept]\n+++\n\n[title: Next]\n'
  const result = parseWithDiagnostics(source)
  const blocks = Array.from(walkAst(result.tree)).filter((node) => node.type === 'settings')
  expect(blocks).toHaveLength(1)
  expect(source.slice(blocks[0]?.body.start.offset, blocks[0]?.body.end.offset)).toBe(
    '# comment\nlayout: content\n',
  )
  expect(
    Array.from(walkAst(result.tree))
      .filter((node) => node.type === 'element')
      .map((node) => node.tagName),
  ).toEqual(['main', 'title'])
  expect(result.diagnostics).toEqual([])
})

it('LANG-021 agrees with existing YAML syntax diagnostics and recovers into later pages', async () => {
  const { readWritten } = await import('../text')
  for (const body of [
    'skip: true\nskip: false',
    'layout: [broken',
    '- invalid mapping',
    'layout: !future value',
    'a: &a [*a]',
  ]) {
    for (const newline of ['\n', '\r\n']) {
      const source = `===\n${body}
===
+++

[main: 😀שלום é]
`.replaceAll('\n', newline)
      const result = parseWithDiagnostics(source)
      const previous = readWritten(source).findings.filter(
        (finding) => finding.code === 'bad-yaml' || finding.code === 'duplicate-setting',
      )
      expect(
        result.diagnostics.map((problem) => ({
          code: problem.code,
          line: problem.position.start.line,
          level: problem.level,
        })),
        body,
      ).toEqual(
        previous.map((finding) => ({
          code: finding.code,
          line: finding.line,
          level: finding.level,
        })),
      )
      expect(
        Array.from(walkAst(result.tree)).some(
          (node) => node.type === 'element' && node.tagName === 'main',
        ),
      ).toBe(true)
      expect(JSON.parse(JSON.stringify(result))).toEqual(result)
    }
  }
})

it('LANG-013 LANG-021 keeps syntax separate from existing settings and layout resolution', async () => {
  const { readWritten, resolve } = await import('../text')
  const source =
    '===\nlayout: content\nfuture: "😀" # kept\n===\n+++\n---\nskip: false\n---\n[main: **Text** and $x$]\n'
  const result = parseWithDiagnostics(source)
  const snapshot = JSON.stringify(result)
  const written = readWritten(source)
  expect(written.settings.layout).toBe('content')
  expect(written.findings.some((finding) => finding.code === 'unknown-setting')).toBe(true)
  expect(result.diagnostics).toEqual([]) // Semantic/schema findings remain the resolver's responsibility.
  resolve(written)
  expect(JSON.stringify(result)).toBe(snapshot)
  expect(parseKoma(source)).toEqual(result.tree)
  const body = Array.from(walkAst(result.tree)).find((node) => node.type === 'element')
  expect(body?.children.find((node) => node.type === 'raw')).toMatchObject({
    value: '**Text** and $x$',
  })
})
