import { describe, expect, it } from 'vitest'
import { loaded } from '../../../../../../../tests/unit/time-limit'
import { tokenize } from '../../tokens'
import { type Child, node } from '../../tree'
import { type InlineSpan, parseInline } from './markdown'

describe('nested emphasis', () => {
  it.each([
    ['***', 'underline'],
    ['___', 'legacy'],
  ] as const)('LANG-011: %s marks both strong and emphasis under its own rules', (mark, mode) => {
    expect(
      parseInline(`Before ${mark}word${mark} after`, undefined, 0, [], false, false, mode),
    ).toEqual([
      'Before ',
      node('strong', [], [node('em', [], ['word'])]),
      ' after',
    ] satisfies Child[])
    const spans: InlineSpan[] = []
    parseInline(`${mark}word${mark}`, spans, 10, [], false, false, mode)
    expect(spans.filter((span) => span.kind === 'strong' || span.kind === 'em')).toEqual([
      { kind: 'strong', from: 13, to: 17 },
      { kind: 'em', from: 13, to: 17 },
    ])
  })
  it('LANG-011, LANG-018: keeps Japanese, literal marks and highlighting', () => {
    expect(parseInline('前***強調***後')).toEqual([
      '前',
      node('strong', [], [node('em', [], ['強調'])]),
      '後',
    ] satisfies Child[])
    expect(parseInline('unfinished ***word')).toEqual(['unfinished ***word'])
    expect(parseInline('***word\\***')).toEqual(['***word***'])
    const source = '[main: 前***強調***後]\n'
    const tokens = tokenize(source)
    expect(
      tokens.some((t) => ['strong', 'em'].includes(t.tag) && source.slice(t.from, t.to) === '強調'),
    ).toBe(true)
  })
})

it('LANG-011: nested emphasis keeps complete math, links, strike and code intact', () => {
  const walk = (children: Child[], head: string): Child[] =>
    children.flatMap((child) =>
      typeof child === 'string'
        ? []
        : [...(child.head === head ? [child] : []), ...walk(child.children, head)],
    )
  const math = parseInline('***a $b*** c$ d***')
  expect(walk(math, 'math')).toEqual([node('math', [], ['b*** c'])])
  const link = parseInline('***a [t](https://example.invalid/***?a) z***')
  expect(walk(link, 'link')).toEqual([
    node('link', [['href', { type: 'string', value: 'https://example.invalid/***?a' }]], ['t']),
  ])
  const strike = parseInline('***a ~~bad*** c~~ d***')
  expect(walk(strike, 's')).toEqual([node('s', [], ['bad*** c'])])
  expect(walk(parseInline('***a `***` b***'), 'code')).toEqual([node('code', [], ['***'])])
  expect(walk(parseInline('***A ___B `___ x*** y` C___ D***'), 'code')).toEqual([
    node('code', [], ['___ x*** y']),
  ])
  expect(walk(parseInline('***A ___B $___ x*** y$ C___ D***'), 'math')).toEqual([
    node('math', [], ['___ x*** y']),
  ])
  expect(
    walk(parseInline('***A ___B [x](https://x.invalid/___?q=x***%20y) C___ D***'), 'link'),
  ).toEqual([
    node('link', [['href', { type: 'string', value: 'https://x.invalid/___?q=x***%20y' }]], ['x']),
  ])
})

it('LANG-011: incomplete repeated delimiters remain responsive', { timeout: loaded(3000) }, () => {
  expect(parseInline('***a ___b '.repeat(2000)).length).toBeGreaterThan(0)
})
