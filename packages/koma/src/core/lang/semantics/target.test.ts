import { describe, expect, it } from 'vitest'
import { readText } from '../text'
import { text } from '../tree'
import { sourceTargetsAt } from './target'

const TALK =
  '===\ntitle: Talk\n===\n\n+++\n\n[title: Why echoes]\n[box #memo x=60% y=70% w=30%: Check]\n[box .tint x=10% y=70% w=30%: First]\n[box .tint x=35% y=70% w=20%: Second]\n\n+++\n\n[title: Thanks]\n[box #memo x=5% y=5% w=10%: Again]\n'

const tree = readText(TALK).tree
const said = (target: Parameters<typeof sourceTargetsAt>[1]) =>
  sourceTargetsAt(tree, target).map((k) => text(k, 'name') ?? text(k, 'id') ?? '?')

describe('the komas a target names (ADR-0020, LANG-016)', () => {
  it('LANG-016: an id names every koma written with it, on any page', () => {
    expect(sourceTargetsAt(tree, { id: 'memo' }).length).toBe(2)
    expect(sourceTargetsAt(tree, { id: 'none' })).toEqual([])
  })

  it('LANG-016: a page and a name name the komas of that name on that page', () => {
    expect(said({ page: 1, name: 'title' })).toEqual(['title'])
    expect(said({ page: 2, name: 'title' })).toEqual(['title'])
    expect(said({ page: 3, name: 'title' })).toEqual([])
  })

  it('LANG-016: the nth of a name, counted from 1 in the order written, names one', () => {
    const page = { page: 1, name: 'box' }
    expect(sourceTargetsAt(tree, page).length).toBe(3)
    const second = sourceTargetsAt(tree, { ...page, nth: 2 })
    expect(second.length).toBe(1)
    expect(text(second[0] ?? { head: '', attrs: [], children: [] }, 'class')).toBe('tint')
    expect(sourceTargetsAt(tree, { ...page, nth: 4 })).toEqual([])
  })

  it("LANG-016: a koma in the page's flow is named as one placed freely is, in the order written", () => {
    const page = (body: string) => readText(`+++\n${body}\n`).tree
    const words = (t: ReturnType<typeof page>, target: Parameters<typeof sourceTargetsAt>[1]) =>
      sourceTargetsAt(t, target).map((k) => JSON.stringify(k.children))
    expect(sourceTargetsAt(page('[box: Hi]'), { page: 1, name: 'box' }).length).toBe(1)
    expect(sourceTargetsAt(page('[box x=10% y=10%: Hi]'), { page: 1, name: 'box' }).length).toBe(1)
    const mixed = page('[box: one]\n[box x=10% y=10%: two]\n[title: T]\n[box: three]')
    expect(words(mixed, { page: 1, name: 'box' }).map((w) => /one|two|three/.exec(w)?.[0])).toEqual(
      ['one', 'two', 'three'],
    )
    expect(words(mixed, { page: 1, name: 'box', nth: 2 })[0]).toContain('two')
    // A koma written inside another stays inside it: only the page's own are counted.
    const nested = page('[box #outer x=5% y=5% w=50% h=50%:\n[box: inner]\n]')
    expect(sourceTargetsAt(nested, { page: 1, name: 'box' }).map((k) => text(k, 'id'))).toEqual([
      'outer',
    ])
  })
})
