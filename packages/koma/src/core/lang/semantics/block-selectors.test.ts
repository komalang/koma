import { expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../format'
import { readTag } from '../parser/tag'
import { applyChange, readWritten, setAttrs } from '../text'
import { tokenize } from '../tokens'
import { type Node, pct, str, text, walk, word } from '../tree'
import { meaningApartFromOrder } from './meaning'

it('LANG-004: separated selectors keep classes in order and precede explicit attributes', () => {
  const tag = readTag('box id=alias #result .outline class=alternate .accent #other:Words', true)
  expect(tag).toMatchObject({
    name: 'box',
    id: 'result',
    classes: ['outline', 'accent'],
    colon: true,
  })
  const source = '[box id=alias #result .outline class=alternate .accent #other: Words]\n'
  const read = readWritten(source)
  const ids: string[] = []
  walk(read.tree, (node) => {
    const id = text(node, 'id')
    if (id) ids.push(id)
  })
  expect(ids).toContain('result')
  expect(
    read.findings.filter(({ code }) => code === 'duplicate-attribute').map(({ detail }) => detail),
  ).toEqual(['id', 'class'])
})

it('LANG-005 LANG-018: continued selectors retain absolute ranges, BOM and CRLF', () => {
  const source =
    '\ufeff[box\r\n  #result\r\n  .outline .accent\r\n  x=10% w=60%\r\n  :\r\n  Body\r\n]\r\n'
  const tags = tokenize(source).filter(({ tag }) => tag === 'id' || tag === 'class')
  expect(tags.map(({ tag, from, to }) => [tag, source.slice(from, to)])).toEqual([
    ['id', '#result'],
    ['class', '.outline'],
    ['class', '.accent'],
  ])
  expect(readWritten(source).findings).toEqual([])
})

it('LANG-006 LANG-011: Markdown links and inline attributes keep their own boundary', () => {
  const source = '[main:\n  [Words #part](https://example.invalid/)\n  [tagged]{.chip}\n]\n'
  const nodes: string[] = []
  walk(readWritten(source).tree, ({ head }) => {
    nodes.push(head)
  })
  expect(nodes).toContain('link')
  expect(nodes).toContain('span')
  expect(readTag('#result .outline:Words', true)).toMatchObject({
    name: null,
    id: 'result',
    classes: ['outline'],
    colon: true,
  })
})

it('FMT-009 LANG-019: explicit format separates old selectors and reaches a fixed point', () => {
  const source = '\ufeff[box #result .outline .accent w=60% x=10%: Words]\r\n'
  const formatted = applyChanges(source, formatKoma(source).changes)
  expect(formatted).toContain('[box #result .outline .accent x=10% w=60%:')
  expect(meaningApartFromOrder(formatted)).toBe(meaningApartFromOrder(source))
  expect(formatKoma(formatted).changes).toEqual([])
  expect(formatted.startsWith('\ufeff')).toBe(true)
  expect(formatted.replaceAll('\r\n', '')).not.toContain('\n')
})

it('FMT-009: separating an old selector keeps duplicate ID precedence', () => {
  const source = '[box #result .outline id=alias #other .accent: Words]\n'
  const formatted = applyChanges(source, formatKoma(source).changes)
  expect(formatted).toContain('[box #result .outline id=alias #other .accent:')
  expect(meaningApartFromOrder(formatted)).toBe(meaningApartFromOrder(source))
  expect(formatKoma(formatted).changes).toEqual([])
})

it('LANG-004 LANG-014: writes separated IDs and classes without rewriting other tag bytes', () => {
  const source = '\ufeff[box #before .outline id=alias #duplicate .accent  x=10%: Words]\r\n'
  let box: Node | undefined
  walk(readWritten(source).tree, (node) => {
    if (node.src?.kind === 'element') box = node
  })
  if (!box) throw new Error('Missing authored box')
  const change = setAttrs(source, box, { id: word('after'), class: str('tint bar'), x: pct(20) })
  if (!change) throw new Error('Missing writeback')
  expect(applyChange(source, change)).toBe(
    '\ufeff[box #after .tint .bar id=alias #duplicate  x=20%: Words]\r\n',
  )
  const removed = setAttrs(source, box, { id: null })
  if (!removed) throw new Error('Missing removal')
  expect(applyChange(source, removed)).toBe('\ufeff[box .outline .accent  x=10%: Words]\r\n')
})

it('LANG-004 FMT-009: writes newly assigned selectors before added attributes', () => {
  const source = '[box: Words]\n'
  let box: Node | undefined
  walk(readWritten(source).tree, (node) => {
    if (node.src?.kind === 'element') box = node
  })
  if (!box) throw new Error('Missing authored box')
  const change = setAttrs(source, box, {
    id: word('next'),
    class: str('outline accent'),
    w: pct(30),
  })
  if (!change) throw new Error('Missing writeback')
  expect(applyChange(source, change)).toBe('[box #next .outline .accent w=30%: Words]\n')
})

it('LANG-004 LANG-014: effective shorthand owns updates even after explicit attributes', () => {
  const source = '[box id=alias class=alias #before .before: Words]\n'
  let box: Node | undefined
  walk(readWritten(source).tree, (node) => {
    if (node.src?.kind === 'element') box = node
  })
  if (!box) throw new Error('Missing authored box')
  const change = setAttrs(source, box, { id: word('after'), class: str('after') })
  if (!change) throw new Error('Missing writeback')
  expect(applyChange(source, change)).toBe('[box id=alias class=alias #after .after: Words]\n')
})

it('LANG-004 FMT-009: inserting an ID into an unnamed box keeps class order', () => {
  const source = '[.outline .accent: Words]\n'
  let box: Node | undefined
  walk(readWritten(source).tree, (node) => {
    if (node.src?.kind === 'element') box = node
  })
  if (!box) throw new Error('Missing authored box')
  const change = setAttrs(source, box, { id: word('next') })
  const cleared = setAttrs(source, box, { id: word('next'), class: null })
  if (!change || !cleared) throw new Error('Missing writeback')
  expect(applyChange(source, change)).toBe('[#next .outline .accent: Words]\n')
  expect(applyChange(source, cleared)).toBe('[#next: Words]\n')
})
