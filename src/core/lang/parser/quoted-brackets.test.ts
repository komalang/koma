import { expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../format'
import { meaning, meaningApartFromOrder } from '../semantics/meaning'
import { readWritten } from '../text'
import { nodes, pages, text, textOf } from '../tree'
import { scanLines } from './lines'

it('recognizes a one-line element with brackets inside a quoted attribute', () => {
  for (const value of ['[', ']', 'a [ b', 'a ] b', 'a [ b ] c', 'a \\"[\\" b']) {
    const source = `[box data-note="${value}": Example]\n`
    const first = scanLines(source).lines[0]
    expect(first?.kind, source).toBe('one')
    if (first?.kind !== 'one') throw new Error('element was not recognized')
    expect(first.tag.attrs).toContainEqual([
      'data-note',
      { type: 'string', value: JSON.parse(`"${value}"`) },
    ])
    const output = applyChanges(source, formatKoma(source).changes)
    // Formatted, the attributed box opens on a line of its own that keeps the quoted value.
    expect(scanLines(output).lines[0]?.kind).toBe('open')
    expect(output).toBe(`[box data-note="${value}":\n  Example\n]\n`)
    expect(applyChanges(output, formatKoma(output).changes)).toBe(output)
  }
})

it('keeps quoted brackets in nested tags separate from Markdown links and the parent closer', () => {
  const source = '[main:\n  [box note="]": A [link](https://example.com)]\n]\n'
  expect(
    scanLines(source)
      .lines.slice(0, 3)
      .map((line) => line.kind),
  ).toEqual(['open', 'one', 'close'])
  const page = pages(readWritten(source).tree)[0]
  const body = page && nodes(page).find((node) => text(node, 'name') === 'main')
  const box = body && nodes(body).find((node) => text(node, 'note') === ']')
  expect(box && text(box, 'note')).toBe(']')
  expect(box && textOf(box)).toContain('A link')
  const formatted = applyChanges(source, formatKoma(source).changes)
  expect(applyChanges(formatted, formatKoma(formatted).changes)).toBe(formatted)
})

it('does not ignore unquoted or invalidly quoted unmatched brackets', () => {
  for (const source of ['[box note=[: Example]\n', '[box note="[\\q": Example]\n']) {
    expect(scanLines(source).lines[0]?.kind, source).not.toBe('one')
  }
})

it('reports a malformed escape and preserves the source during formatting', () => {
  const source = '[box note="bad\\q": Example]\n'
  expect(readWritten(source).findings).toContainEqual(
    expect.objectContaining({ code: 'bad-value', detail: 'note' }),
  )
  expect(applyChanges(source, formatKoma(source).changes)).toBe(source)
})

it('formats only optional quotes without changing meaning or losing unsafe values', () => {
  const source =
    '[box w="40%" weight="2" data-label="hello" data-custom="12" data-note="a ] b" style="color: red": Example]\n'
  const output = applyChanges(source, formatKoma(source).changes)
  expect(output).toBe(
    '[box w=40% weight=2 style="color: red" data-label=hello data-custom="12" data-note="a ] b":\n  Example\n]\n',
  )
  // FMT-009: the formatter puts the known attributes before the others, and nothing else moves.
  expect(meaningApartFromOrder(output)).toBe(meaningApartFromOrder(source))
  expect(applyChanges(output, formatKoma(output).changes)).toBe(output)
})

it('preserves the value and meaning of quoted escapes and CSS delimiters', () => {
  const source = '[box style="color: red; --note: \\"[x]\\"" note="a\\\\b": Example]\n'
  const output = applyChanges(source, formatKoma(source).changes)
  expect(meaning(output)).toBe(meaning(source))
  expect(output).toContain('style="color: red; --note: \\"[x]\\""')
  expect(output).toContain('note="a\\\\b"')
  expect(applyChanges(output, formatKoma(output).changes)).toBe(output)
})
