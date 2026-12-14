import { expect, it } from 'vitest'
import { buildDeck } from './deck'
import { followInnerKoma, followKomas } from './follow'
import { type SelectionEdit, survivingKoma } from './selection-edit'

const a = '[box x=10% y=10% w=30%: Original]'
const b = '[box x=45% y=10% w=30%: Replacement]'
const source = `[title: Fictional]\n${a}\n`
const slideOf = (text: string) => {
  const slide = buildDeck(text, undefined).slides[0]
  if (!slide) throw new Error('Missing slide')
  return slide
}

it('LANG-016: full anonymous replacement and unknown snapshot changes release selection', () => {
  const old = slideOf(source),
    changed = source.replace(a, b),
    next = slideOf(changed)
  const index = old.content.boxes.findIndex((box) => box.from === source.indexOf(a))
  const cases: SelectionEdit[][] = [
    [],
    [
      {
        before: source,
        after: changed,
        kind: 'source',
        changes: [{ from: source.indexOf(a), to: source.indexOf(a) + a.length, insert: b }],
      },
    ],
  ]
  for (const edits of cases)
    expect(
      followKomas(
        old.content.boxes,
        [index],
        next.content.boxes,
        survivingKoma(edits, source, changed, old.from),
      ),
    ).toEqual([])
})

it('LANG-016: internal body and geometry edits preserve selection with exact writer ranges', () => {
  const old = slideOf(source),
    index = old.content.boxes.findIndex((box) => box.from === source.indexOf(a))
  for (const [value, replacement] of [
    ['Original', 'Edited'],
    ['10%', '45%'],
  ] as const) {
    const changed = source.replace(value, replacement),
      from = source.indexOf(value)
    const edit: SelectionEdit = {
      before: source,
      after: changed,
      kind: 'source',
      changes: [{ from, to: from + value.length, insert: replacement }],
    }
    expect(
      followKomas(
        old.content.boxes,
        [index],
        slideOf(changed).content.boxes,
        survivingKoma([edit], source, changed, old.from),
      ),
    ).toEqual([index])
  }
})

it('LANG-016: source reorder without writer evidence releases even unchanged unique nodes', () => {
  const second = '[box x=60%: Other]\n',
    before = source + second
  const old = slideOf(before),
    index = old.content.boxes.findIndex((box) => box.from === before.indexOf(a))
  const after = before.replace(`${a}\n${second}`, `${second}${a}\n`),
    next = slideOf(after)
  const [at] = followKomas(
    old.content.boxes,
    [index],
    next.content.boxes,
    survivingKoma([], before, after, old.from),
  )
  expect(at).toBeUndefined()
})

it('LANG-016: nested replacement releases selection while an internal edit follows its parent', () => {
  const before = `[box #parent x=0% y=0% w=90%:\n${a}\n]\n`,
    old = slideOf(before)
  const at = before.indexOf(a),
    after = before.replace(a, b),
    next = slideOf(after)
  expect(followInnerKoma(old, at, next, survivingKoma([], before, after, old.from))).toBeUndefined()
  const edited = before.replace('Original', 'Edited'),
    from = before.indexOf('Original')
  expect(
    followInnerKoma(
      old,
      at,
      slideOf(edited),
      survivingKoma(
        [
          {
            before,
            after: edited,
            kind: 'source',
            changes: [{ from, to: from + 8, insert: 'Edited' }],
          },
        ],
        before,
        edited,
        old.from,
      ),
    ),
  ).toBe(at)
})

it('LANG-016: duplicate explicit ids cannot redirect the selected box', () => {
  const before = '[box #same x=10%: First]\n[box #same x=50%: Second]\n'
  const old = slideOf(before),
    after = slideOf(before.replace('First', 'Edited'))
  expect(followKomas(old.content.boxes, [1], after.content.boxes)).toEqual([])
})

it('LANG-016: evidence must match both whole source versions and preserve both source boundaries', () => {
  const old = slideOf(source),
    node = old.content.boxes.find((box) => box.from === source.indexOf(a))?.node
  if (!node?.src) throw new Error('Missing source node')
  const after = source.replace('Original', 'Edited'),
    from = source.indexOf('Original')
  const edit: SelectionEdit = {
    before: source,
    after,
    kind: 'source',
    changes: [{ from, to: from + 8, insert: 'Edited' }],
  }
  const next = slideOf(after).content.boxes.find((box) => box.from === node.src?.from)?.node
  if (!next) throw Error('Missing changed node')
  expect(survivingKoma([edit], source, after, 0)(node, next, false)).toBe(true)
  expect(survivingKoma([edit], source, `${after}\n`, 0)(node, next, false)).toBe(false)
  expect(
    survivingKoma(
      [{ ...edit, changes: [{ from: node.src.from, to: from + 8, insert: 'Edited' }] }],
      source,
      after,
      0,
    )(node, next, false),
  ).toBe(false)
})

it('LANG-016: raw full-node replacement releases unchanged content and ids, while explicit writer moves preserve identity', () => {
  for (const text of [source, source.replace('[box ', '[box #known ')]) {
    const old = slideOf(text),
      index = old.content.boxes.findIndex((box) => box.from === text.indexOf('[box'))
    for (const kind of ['source', 'writer'] as const) {
      const edit: SelectionEdit = {
        before: text,
        after: text,
        kind,
        changes: [{ from: 0, to: text.length, insert: text }],
      }
      expect(
        followKomas(
          old.content.boxes,
          [index],
          old.content.boxes,
          survivingKoma([edit], text, text, 0),
        ),
      ).toEqual(kind === 'source' ? [] : [index])
    }
  }
})

it('LANG-016: a surviving internally edited node cannot fall back onto a new sibling after balanced add/delete', () => {
  const other = '[box x=60%: Other]\n',
    before = source + other,
    old = slideOf(before)
  const index = old.content.boxes.findIndex((box) => box.from === before.indexOf(a)),
    start = before.indexOf(a)
  const added = '[box x=0%: New]\n',
    from = before.indexOf('Original')
  const after =
    before.slice(0, start) +
    added +
    before.slice(start).replace('Original', 'Edited').replace(other, '')
  const edit: SelectionEdit = {
    before,
    after,
    kind: 'source',
    changes: [
      { from: start, to: start, insert: added },
      { from, to: from + 8, insert: 'Edited' },
      { from: before.indexOf(other), to: before.length, insert: '' },
    ],
  }
  expect(
    followKomas(
      old.content.boxes,
      [index],
      slideOf(after).content.boxes,
      survivingKoma([edit], before, after, 0),
    ),
  ).toEqual([])
})
