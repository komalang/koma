import { describe, expect, it } from 'vitest'
import { readWritten } from '../text'
import { isElement, text, walk } from '../tree'
import { positionIndex } from './position'

describe('unist positions over the exact UTF-16 source', () => {
  it('counts BOM, astral characters, combining marks, tabs and CRLF without normalization', () => {
    const source = '\ufeffA\r\n😀e\u0301\tB\n'
    const index = positionIndex(source)
    expect(index.point(0)).toEqual({ line: 1, column: 1, offset: 0 })
    expect(index.point(1)).toEqual({ line: 1, column: 2, offset: 1 })
    expect(index.point(3)).toEqual({ line: 1, column: 4, offset: 3 })
    expect(index.point(4)).toEqual({ line: 2, column: 1, offset: 4 })
    expect(index.point(6)).toEqual({ line: 2, column: 3, offset: 6 })
    expect(index.point(9)).toEqual({ line: 2, column: 6, offset: 9 })
    expect(index.point(source.length)).toEqual({ line: 3, column: 1, offset: 11 })
    expect(source.slice(index.range(4, 8).start.offset, index.range(4, 8).end.offset)).toBe(
      '😀e\u0301',
    )
  })
  it('handles CR-only and final empty lines and refuses invalid ranges', () => {
    const index = positionIndex('a\rb\r')
    expect(index.point(2)).toEqual({ line: 2, column: 1, offset: 2 })
    expect(index.point(4)).toEqual({ line: 3, column: 1, offset: 4 })
    for (const offset of [-1, 5, 0.5, Number.NaN])
      expect(() => index.point(offset)).toThrow(RangeError)
    expect(() => index.range(2, 1)).toThrow(RangeError)
  })

  it('keeps existing source element ranges aligned with UTF-16 input', () => {
    const source = '﻿[title: 😀]\r\n+++\r\n\r\n[main: é]\r\n'
    const index = positionIndex(source)
    const elements: { name: string; from: number; to: number }[] = []
    walk(readWritten(source).tree, (node) => {
      if (isElement(node))
        elements.push({ name: text(node, 'name') ?? '', from: node.src.from, to: node.src.to })
      return undefined
    })
    expect(elements.map((element) => element.name)).toEqual(['title', 'main'])
    // Current raw-CRLF reads include the carriage return in the element span.
    // The new index reports positions in that exact input without normalizing it.
    expect(source.slice(elements[0]?.from, elements[0]?.to)).toBe('[title: 😀]\r')
    expect(index.point(elements[0]?.from ?? -1)).toEqual({ line: 1, column: 2, offset: 1 })
    expect(source.slice(elements[1]?.from, elements[1]?.to)).toBe('[main: e\u0301]\r')
    expect(index.point(elements[1]?.from ?? -1).line).toBe(4)
  })
})

it('LANG-013 keeps exact positions when reusing complete scanner lines and when rejecting partial coverage', async () => {
  const { scanLines } = await import('../parser/lines')
  for (const source of [
    '',
    '\ufeff[main: 😀é]\n[^id]: שלום\n',
    '[main:\n  Last]\n',
    'a\r\nb\r\n',
    'a\rb\r',
  ]) {
    const scan = scanLines(source)
    const expected = positionIndex(source)
    for (const lines of [scan.lines, scan.lines.slice(1), scan.lines.slice(0, -1)]) {
      const actual = positionIndex(source, lines)
      for (let offset = 0; offset <= source.length; offset++)
        expect(actual.point(offset)).toEqual(expected.point(offset))
    }
  }
  const fc = await import('fast-check')
  fc.assert(
    fc.property(
      fc.array(
        fc.constantFrom(
          '😀é\n',
          '[main:\n',
          '  Last]\n',
          '---\n',
          '::: \n',
          '[^id]: Note\n',
          '\t',
          'plain',
          '\ufeff',
        ),
        { maxLength: 12 },
      ),
      (parts) => {
        const source = parts.join('')
        const actual = positionIndex(source, scanLines(source).lines)
        const expected = positionIndex(source)
        for (let offset = 0; offset <= source.length; offset++)
          expect(actual.point(offset)).toEqual(expected.point(offset))
      },
    ),
    { numRuns: 200, seed: 20261109 },
  )
})
