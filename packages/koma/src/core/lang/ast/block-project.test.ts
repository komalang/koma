import { expect, it, vi } from 'vitest'
import * as scanner from '../parser/lines'
import * as written from '../text'
import { direct, directText, readThrough, resolveCopy } from './read.test-util'

it('LANG-005 LANG-013 projects complete multiline bodies and nested elements with one document scan', () => {
  const source =
    '\ufeff===\r\ntitle: Sample\r\n===\r\n[main:\r\n  😀é **Text**\r\n  [box #note: Nested]\r\n  Last\r\n]\r\n'
  const expected = direct(source)
  const scans = vi.spyOn(scanner, 'scanLines')
  const reads = vi.spyOn(written, 'readWritten')
  try {
    const result = readThrough(source)
    expect(scans).toHaveBeenCalledTimes(1)
    expect(reads).not.toHaveBeenCalled()
    expect(result.written).toEqual(expected)
    expect(resolveCopy(result)).toEqual(written.resolve(structuredClone(expected)))
  } finally {
    scans.mockRestore()
    reads.mockRestore()
  }
})

it('LANG-005 LANG-012 LANG-014 retains opening payload, inline closers, fences and literal bodies', () => {
  const fixtures = [
    '[main: First\n  Second\n]\n',
    '[main:\n  First\n  Last] \t\n',
    '[main:\n  [col:\n    Left\n  ]\n  [col:\n    Right\n  ]\n]\n',
    '[main:\n  ```text\n  [main: code]\n  ```\n  $$\n  x^2\n  $$\n]\n',
    '[code language=js:\n  const x = "[main: text]"\n]\n',
    '[main:\n  [unknown]\n  Text\n]\n',
    '[main:\n  [group #pair:\n    [box #one: Nested]\n    [col:\n      [box #two: Inner]\n    ]\n  ]\n  [box #next: Sibling]\n]\n',
    '[main:\n  [box\n    #note x=5%:\n    Continued\n  ] \t\n]\n',
  ]
  for (const fixture of fixtures)
    for (const newline of ['\n', '\r\n']) {
      const source = `\ufeff${fixture.replaceAll('\n', newline)}`
      const result = readThrough(source)
      expect(result.written, source).toEqual(direct(source))
      expect(resolveCopy(result), source).toEqual(directText(source))
      const block = result.syntax.children
        .flatMap((node) => (node.type === 'page' ? node.children : []))
        .find((node) => node.type === 'element')
      if (block?.type !== 'element' || !block.opening || !block.closing)
        throw Error('Missing block source delimiters')
      expect(source.slice(block.opening.start.offset, block.opening.end.offset)).toBe(
        source.split('\n')[0],
      )
      expect(source[block.closing.bracket]).toBe(']')
      expect(JSON.parse(JSON.stringify(result.syntax))).toEqual(result.syntax)
    }
})

it('LANG-005 LANG-006 preserves recovery across unfinished blocks and later pages', () => {
  for (const source of [
    '[main:\n  Unfinished\n+++\n\n[title: Next]\n',
    '[main:\n  ```\n  Missing fence\n]\n',
    '[main:\n  [box:\n    Missing\n]\n',
  ]) {
    const result = readThrough(source)
    expect(result.written).toEqual(direct(source))
    expect(resolveCopy(result)).toEqual(directText(source))
  }
})

it('LANG-005 LANG-012 preserves closed block projection across generated Markdown, nesting and CRLF', async () => {
  const fc = await import('fast-check')
  const chunks = [
    '  Text 😀é שלום\n',
    '  - one\n  - two\n',
    '  [box #note: Nested]\n',
    '  ```text\n  [main: protected]\n  ```\n',
    '  $$\n  x^2\n  $$\n',
    '  [col:\n    Column\n  ]\n',
    '\n',
  ]
  fc.assert(
    fc.property(
      fc.array(fc.constantFrom(...chunks), { minLength: 0, maxLength: 8 }),
      fc.boolean(),
      (parts, crlf) => {
        const source = `\ufeff[main custom="kept":\n${parts.join('')}]
+++

[title: Next]
`.replaceAll('\n', crlf ? '\r\n' : '\n')
        const result = readThrough(source)
        expect(result.written).toEqual(direct(source))
        const syntax = JSON.stringify(result.syntax)
        expect(resolveCopy(result)).toEqual(directText(source))
        expect(JSON.stringify(result.syntax)).toBe(syntax)
      },
    ),
    { numRuns: 300, seed: 20261108 },
  )
})

it('LANG-006 LANG-013 LANG-020 reads unfinished CSS and settings through the Koma AST with one scan', () => {
  for (const source of [
    ':::\nbody { color: red; }\n+++\n\n[main: Text]\n',
    '+++\nlayout: "unfinished\n[main: Text]\n',
  ]) {
    const expected = direct(source)
    const scans = vi.spyOn(scanner, 'scanLines')
    try {
      const result = readThrough(source)
      expect(scans).toHaveBeenCalledTimes(1)
      expect(result.written).toEqual(expected)
    } finally {
      scans.mockRestore()
    }
  }
})

it('LANG-014 LANG-015 keeps multiline local writer and inverse ranges exact', async () => {
  const { walk, isElement, text, pct } = await import('../tree')
  for (const fixture of [
    '[main #target x=5% custom="😀": First\n  Last] \t\n',
    '[main:\n  [box #target x=5% custom="😀":\n    Inner\n  ] \t\n]\n',
  ]) {
    const source = `\ufeff; kept\n${fixture}`.replaceAll('\n', '\r\n')
    const snapshot = readThrough(source)
    let target: import('../tree').Node | undefined
    walk(snapshot.written.tree, (node) => {
      if (isElement(node) && text(node, 'id') === 'target') target = node
      return undefined
    })
    if (!target) throw Error('Missing authored target')
    const change = written.setAttrs(source, target, { x: pct(20) })
    if (!change) throw Error('Missing safe local edit')
    const next = written.applyChange(source, change)
    expect(next).toBe(source.replace('x=5%', 'x=20%'))
    expect(readThrough(next).written).toEqual(direct(next))
    const inverse = {
      from: change.from,
      to: change.from + change.insert.length,
      insert: source.slice(change.from, change.to),
    }
    expect(written.applyChange(next, inverse)).toBe(source)
  }
})

it('LANG-006 LANG-027 hides a group without a colon and retains its next sibling', () => {
  const result = readThrough('[group\n  [box: Held]\n]\n[box: Visible]\n')
  expect(result.written.findings[0]?.code).toBe('missing-colon')
  const written = JSON.stringify(result.written.tree)
  expect(written).not.toContain('Held')
  expect(written).toContain('Visible')
})
