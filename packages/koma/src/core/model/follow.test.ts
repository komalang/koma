import { describe, expect, it } from 'vitest'
import { buildDeck } from './deck'
import { followKomas } from './follow'

const boxesOf = (text: string) => buildDeck(text, undefined).slides[0]?.content.boxes ?? []

const PAGE =
  '+++\n\n[title: Plan]\n[box #memo x=60% y=70% w=30%: Check]\n[box x=10% y=10% w=20%: A]\n[box x=20% y=20% w=20%: B]\n'

describe('following komas as the text changes (LANG-016)', () => {
  it('LANG-016: a koma inserted before keeps the selection on the same koma, by its id', () => {
    const before = boxesOf(PAGE)
    const memo = before.findIndex((b) => b.id === 'memo')
    const after = boxesOf(
      PAGE.replace('[title: Plan]\n', '[title: Plan]\n[box #first x=5% y=5% w=10%: First]\n'),
    )
    const [index] = followKomas(before, [memo], after)
    expect(after[index ?? -1]?.id).toBe('memo')
  })

  it('LANG-016: a koma without an id is followed by its name and its order among komas so named', () => {
    const before = boxesOf(PAGE)
    const b = before.findIndex((x) => boxesTextOf(PAGE, x).includes(': B'))
    // A koma of another name added before changes nothing for the plain ones.
    const added = PAGE.replace('[title: Plan]\n', '[title: Plan]\n[label: Step]\n')
    const after = boxesOf(added)
    const [index] = followKomas(before, [b], after)
    expect(boxesTextOf(added, after[index ?? -1])).toContain(': B')
    // One taken out is let go.
    expect(
      followKomas(before, [b], boxesOf(PAGE.replace('[box x=20% y=20% w=20%: B]\n', ''))),
    ).toEqual([])
  })

  it('LANG-016: anonymous siblings follow their content through reorder and undo, and deletion clears selection', () => {
    const a = '[box x=10% y=10% w=20%: A]\n'
    const b = '[box x=20% y=20% w=20%: B]\n'
    const before = boxesOf(PAGE)
    const aIndex = before.findIndex((box) => boxesTextOf(PAGE, box).includes(': A'))
    const reordered = PAGE.replace(a + b, b + a)
    const after = boxesOf(reordered)
    const [moved] = followKomas(before, [aIndex], after)
    expect(boxesTextOf(reordered, after[moved ?? -1])).toContain(': A')
    const [undone] = followKomas(after, [moved ?? -1], before)
    expect(boxesTextOf(PAGE, before[undone ?? -1])).toContain(': A')
    expect(followKomas(before, [aIndex], boxesOf(PAGE.replace(a, '')))).toEqual([])
    const edited = PAGE.replace(': A]', ': Updated]')
    const afterEdit = boxesOf(edited)
    const [stillSelected] = followKomas(before, [aIndex], afterEdit)
    expect(boxesTextOf(edited, afterEdit[stillSelected ?? -1])).toContain(': Updated')
    // Removing A and adding C in one external transaction must not select the surviving B.
    const replaced = PAGE.replace(a + b, `${b}[box x=40% y=40% w=20%: C]\n`)
    expect(followKomas(before, [aIndex], boxesOf(replaced))).toEqual([])
  })

  it('LANG-016: a surviving sibling stays selected, but identical ambiguous siblings are released', () => {
    const a = '[box x=10% y=10% w=20%: A]\n'
    const b = '[box x=20% y=20% w=20%: B]\n'
    const before = boxesOf(PAGE)
    const bIndex = before.findIndex((box) => boxesTextOf(PAGE, box).includes(': B'))
    const removedA = PAGE.replace(a, '')
    const remaining = boxesOf(removedA)
    const [followed] = followKomas(before, [bIndex], remaining)
    expect(boxesTextOf(removedA, remaining[followed ?? -1])).toContain(': B')

    const same = PAGE.replace(b, a)
    const duplicates = boxesOf(same)
    const first = duplicates.findIndex((box) => boxesTextOf(same, box).includes(': A'))
    expect(followKomas(duplicates, [first], boxesOf(same.replace(a, '')))).toEqual([])
    const balanced = `${same.replace(a, '')}[box x=40% y=40% w=20%: C]\n`
    expect(followKomas(duplicates, [first], boxesOf(balanced))).toEqual([])
  })
})

function boxesTextOf(text: string, box: { from: number; to: number } | undefined) {
  const slide = buildDeck(text, undefined).slides[0]
  return box && slide ? slide.content.text.slice(box.from, box.to) : ''
}
