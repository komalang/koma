import { expect, it } from 'vitest'
import { pageSourceViews } from './page-source'

it('SRC-016: hides only boundary regions and keeps page settings, notes and body', () => {
  const source =
    '===\ntitle: Example\n===\n\n---\nclass: marked\n---\n\n[title: First]\n"""\nNote\n"""\n\n+++\n\n\n[title: Second]\n\n'
  const ranges = pageSourceViews(source)
  expect(ranges.map((r) => source.slice(r.from, r.to))).toEqual([
    '---\nclass: marked\n---\n\n[title: First]\n"""\nNote\n"""',
    '[title: Second]',
  ])
  expect(ranges[1]?.ownerFrom).toBe(source.indexOf('+++'))
  expect(
    source.slice(
      required(required(ranges[1]).boundary).from,
      required(required(ranges[1]).boundary).to,
    ),
  ).toBe('+++')
})
it('SRC-016: empty pages and CRLF keep bounded insertion points without source rewriting', () => {
  const source = '[title: First]\r\n\r\n++++\r\n\r\n+++\r\n'
  const ranges = pageSourceViews(source)
  expect(ranges).toHaveLength(3)
  expect(source.slice(required(ranges[0]).from, required(ranges[0]).to)).toBe('[title: First]')
  for (const r of ranges.slice(1)) expect(r.from).toBe(r.to)
  expect(ranges.at(-1)?.to).toBe(source.length)
})

function required<T>(value: T | undefined | null): T {
  if (value == null) throw Error('Missing fixture result')
  return value
}
