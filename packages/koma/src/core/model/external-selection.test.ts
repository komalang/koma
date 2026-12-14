import { expect, it } from 'vitest'
import { buildDeck } from './deck'
import { followInnerKoma, followKomas } from './follow'
import { survivingKoma } from './selection-edit'

const slideOf = (source: string) => {
  const slide = buildDeck(source, undefined).slides[0]
  if (!slide) throw Error('Missing slide')
  return slide
}
const follow = (
  before: string,
  after: string,
  marker: string,
  kind: 'external' | 'snapshot' = 'external',
) => {
  const old = slideOf(before),
    next = slideOf(after)
  const index = old.content.boxes.findIndex((box) => box.from === before.indexOf(marker))
  const match = survivingKoma(
    [{ before, after, kind, changes: [] }],
    before,
    after,
    old.from,
    next.from,
  )
  return followKomas(old.content.boxes, [index], next.content.boxes, match).map(
    (at) => next.content.boxes[at]?.from,
  )
}
const box = '[box #memo x=50%: Original]\n'
const source = `[title: Heading]\n[main: Text]\n${box}`

it('IO-001, LANG-016: a clean external insertion preserves an identified element and changed singleton slots', () => {
  const inserted = `[box #new x=1%: New]\n${source}`
  expect(follow(source, inserted, box)).toEqual([inserted.indexOf(box)])
  for (const [marker, value, changed] of [
    ['[box #memo', 'Original', 'Rewritten'],
    ['[title:', 'Heading', 'Revised heading'],
    ['[main:', 'Text', 'Revised body'],
  ]) {
    const after = source.replace(value as string, changed as string)
    expect(follow(source, after, marker as string)).toEqual([after.indexOf(marker as string)])
    expect(follow(source, after, marker as string, 'snapshot')).toEqual([])
  }
})

it('IO-001, LANG-016: unchanged unique elements follow reorder and its inverse without ordinal identity', () => {
  const anonymous = '[box x=10%: Anonymous]\n'
  const before = source + anonymous,
    after = anonymous + source
  expect(follow(before, after, box)).toEqual([after.indexOf(box)])
  expect(follow(after, before, box)).toEqual([before.indexOf(box)])
  expect(follow(before, after, anonymous)).toEqual([0])
  expect(follow(before, before.replace('Anonymous', 'Replacement'), anonymous)).toEqual([])
})

it('IO-001, LANG-016: deletion, changed tags, duplicate ids and duplicate slots release selection', () => {
  for (const after of [
    source.replace(box, ''),
    source.replace(box, '[title #memo: Replacement]\n'),
    source.replace(box, '[box #memo x=5%: Replacement]\n'),
    `${source}[box #memo x=1%: Duplicate]\n`,
    `${source}+++\n\n[box #memo x=1%: Other page]\n`,
  ])
    expect(follow(source, after, box)).toEqual([])
  expect(
    follow(
      `${source}[title: Duplicate]\n`,
      `${source.replace('Heading', 'Revised')}[title: Duplicate]\n`,
      '[title:',
    ),
  ).toEqual([])
  const anonymous = '[box x=10%: Same]\n'
  expect(follow(source + anonymous + anonymous, source + anonymous + anonymous, anonymous)).toEqual(
    [],
  )
})

it('IO-001, LANG-016: nested identity requires the same source parent and page', () => {
  const before = `[main:\n[box #parent x=1%:\n${box}]\n]\n`
  const after = before.replace('Original', 'Rewritten')
  const old = slideOf(before),
    next = slideOf(after),
    at = before.indexOf(box)
  const evidence = (value: string) =>
    survivingKoma([{ before, after: value, kind: 'external', changes: [] }], before, value, 0)
  expect(followInnerKoma(old, at, next, evidence(after))).toBe(after.indexOf('[box #memo'))
  const moved = `[main:\n[box #other x=1%:\n${box}]\n]\n`
  expect(followInnerKoma(old, at, slideOf(moved), evidence(moved))).toBeUndefined()
  const reparented = `[main:\n[box #parent x=1%: Parent]\n${box}]\n`
  expect(followInnerKoma(old, at, slideOf(reparented), evidence(reparented))).toBeUndefined()
  const otherPage = `[title: Earlier]\n+++\n${before}`
  expect(followInnerKoma(old, at, slideOf(otherPage), evidence(otherPage))).toBeUndefined()
})

it('IO-001, LANG-016: page ids participate in document-wide collision checks', () => {
  const before = `---\nid: memo\n---\n${source}`
  expect(follow(before, before.replace('Original', 'Revised'), box)).toEqual([])
  expect(follow(before, before.replace('Original', 'Revised'), '[title:')).toEqual([])
  const after = `${source}+++\n---\nid: memo\n---\n[title: Other page]\n`
  expect(follow(source, after, box)).toEqual([])
})

it('IO-001, LANG-016: a nested slot name does not grant singleton continuity to an anonymous child', () => {
  const before = '[box #parent x=10% y=10% w=70% h=70%:\n[title: Original nested]\n]\n'
  const after = before.replace('Original nested', 'Unrelated replacement')
  const old = slideOf(before),
    next = slideOf(after)
  const evidence = survivingKoma(
    [{ before, after, kind: 'external', changes: [] }],
    before,
    after,
    old.from,
    next.from,
  )
  expect(followInnerKoma(old, before.indexOf('[title:'), next, evidence)).toBeUndefined()
})

it('IO-001, LANG-016: anonymous page deletion or exchange cannot redirect a singleton slot', () => {
  const first = '[title: First]\n[main: First body]\n'
  const second = '[title: Second]\n[main: Second body]\n'
  const before = `${first}+++\n\n${second}`
  expect(follow(before, second, '[title:')).toEqual([])
  expect(follow(before, `${second}+++\n\n${first}`, '[title:')).toEqual([])
  expect(follow(before, before.replace('First body', 'Revised first body'), '[title:')).toEqual([0])
})
