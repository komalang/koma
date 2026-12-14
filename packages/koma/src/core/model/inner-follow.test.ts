import { describe, expect, it } from 'vitest'
import { buildDeck } from './deck'
import { followInnerKoma } from './follow'

const slideOf = (source: string) => {
  const slide = buildDeck(source, undefined).slides[0]
  if (!slide) throw new Error('Missing slide')
  return slide
}
const wrap = (children: string) =>
  `[title: Fictional]\n[box #outer x=10% y=25% w=70% h=60%:\n${children}]\n`

describe('following inner selections', () => {
  for (const named of [true, false])
    it(`LANG-016: identical anonymous children stay with their ${named ? 'named' : 'anonymous'} parent through parent reorder`, () => {
      const child = '[box x=10% y=10% w=40% h=30%: Same]\n'
      const left = `[box ${named ? '#left' : '.left'} x=10% y=20% w=35% h=50%:\n${child}]\n`
      const right = `[box ${named ? '#right' : '.right'} x=55% y=20% w=35% h=50%:\n${child}]\n`
      const before = slideOf(`[title: Fictional]\n${left}${right}`)
      const after = slideOf(`[title: Fictional]\n${right}${left}`)
      const selected = before.content.text.indexOf(child)
      const expected = after.content.text.indexOf(left) + left.indexOf(child)
      expect(followInnerKoma(before, selected, after)).toBe(expected)
      expect(followInnerKoma(after, expected, before)).toBe(selected)
    })

  it('LANG-016: indistinguishable anonymous parents or duplicate children release an ambiguous selection', () => {
    const child = '[box: Same]\n'
    const parent = `[box x=10% y=20% w=35% h=50%:\n${child}]\n`
    const source = `[title: Fictional]\n${parent}${parent}`
    const before = slideOf(source)
    const after = slideOf(
      source.replace('[title: Fictional]\n', '[title: Fictional]\n; inserted\n'),
    )
    expect(followInnerKoma(before, before.content.text.indexOf(child), after)).toBeUndefined()
    const duplicateChildren = slideOf(wrap(child + child))
    expect(
      followInnerKoma(
        duplicateChildren,
        duplicateChildren.content.text.indexOf(child),
        duplicateChildren,
      ),
    ).toBeUndefined()
  })

  it('LANG-016: named descendants follow preceding comments, deeper nesting and attribute edits', () => {
    const child = '[box #child x=10%: Child]\n'
    const source = wrap(`[box #holder:\n${child}]\n`)
    const before = slideOf(source)
    const next = slideOf(source.replace('[box #holder', '; keep\n[box #holder w=80%'))
    const at = before.content.text.indexOf('[box #child')
    expect(followInnerKoma(before, at, next)).toBe(next.content.text.indexOf('[box #child'))
    expect(followInnerKoma(next, next.content.text.indexOf('[box #child'), before)).toBe(at)
  })

  it('LANG-016: anonymous children follow unique content through insertion and reorder; deletion releases them', () => {
    const a = '[box x=10%: A]\n',
      b = '[box x=20%: B]\n',
      c = '[box x=30%: C]\n'
    const source = wrap(a + b)
    const before = slideOf(source)
    const at = before.content.text.indexOf(a)
    const after = slideOf(wrap(c + b + a))
    expect(followInnerKoma(before, at, after)).toBe(after.content.text.indexOf(a))
    expect(followInnerKoma(before, at, slideOf(wrap(b)))).toBeUndefined()
    expect(followInnerKoma(before, at, slideOf(wrap(a + a + b)))).toBeUndefined()
  })

  it('LANG-016: duplicate ids and a child moved to an outer box do not choose an unrelated inner target', () => {
    const a = '[box #child x=10%: A]\n'
    const before = slideOf(wrap(a))
    const at = before.content.text.indexOf(a)
    expect(followInnerKoma(before, at, slideOf(wrap(a + a)))).toBeUndefined()
    expect(followInnerKoma(before, at, slideOf(wrap('') + a))).toBeUndefined()
  })

  it('LANG-016: provisional attribute changes and their rollback retain the same child identity', () => {
    const a = '[box x=10%: A]\n'
    const before = slideOf(wrap(a))
    const preview = slideOf(wrap(a.replace('10%', '20%')))
    const at = before.content.text.indexOf(a)
    const moved = followInnerKoma(before, at, preview)
    if (moved === undefined) throw new Error('Selection was lost')
    expect(followInnerKoma(preview, moved, before)).toBe(at)
  })
})
