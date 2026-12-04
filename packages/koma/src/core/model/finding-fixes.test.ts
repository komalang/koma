import { ChangeSet, Text } from '@codemirror/state'
import { describe, expect, it } from 'vitest'
import { type FindingFix, fixChanges, fixesToMake, makeFixes } from './finding-fixes'

const fix = (from: number, to: number, insert: string): FindingFix => ({ from, to, insert })

/** The text an editor makes from the changes in one step, as the app's source does. */
const inOneStep = (text: string, fixes: readonly FindingFix[]) =>
  ChangeSet.of(fixChanges(fixes), text.length)
    .apply(Text.of(text.split('\n')))
    .toString()

describe('CLI-010, FP-029: the fixes `koma check --write` makes, and the app’s in one step', () => {
  it('CLI-010: overlapping fixes keep the later one in the text, as the command does', () => {
    const text = 'abcdefghij'
    // 2–6 overlaps 4–8: the one starting later is made, the other left.
    const fixes = [fix(2, 6, 'X'), fix(4, 8, 'Y'), fix(9, 10, 'Z')]
    expect(fixesToMake(fixes)).toEqual([fix(9, 10, 'Z'), fix(4, 8, 'Y')])
    expect(makeFixes(text, fixes)).toBe('abcdYiZ')
  })

  it('CLI-010: a fix found twice is made twice, and inserts at one place keep their order', () => {
    const text = 'ab'
    const fixes = [fix(1, 1, '1'), fix(1, 1, '2'), fix(1, 1, '1')]
    // Each insert is made after the ones found before it, at the same place, so it comes first.
    expect(makeFixes(text, fixes)).toBe('a121b')
    expect(makeFixes(text, [fix(1, 1, 'x'), fix(1, 1, 'y')])).toBe('ayxb')
  })

  it('FP-029: the editor’s one step makes the same text as the command', () => {
    const cases: [string, FindingFix[]][] = [
      ['abcdefghij', [fix(2, 6, 'X'), fix(4, 8, 'Y'), fix(9, 10, 'Z')]],
      ['ab', [fix(1, 1, '1'), fix(1, 1, '2'), fix(1, 1, '3')]],
      ['line h=4px:]\nline h=8px:]', [fix(4, 10, ''), fix(17, 23, ''), fix(4, 10, '')]],
      ['abc', [fix(1, 1, 'X'), fix(1, 2, 'Y'), fix(0, 1, 'Z')]],
    ]
    for (const [text, fixes] of cases) expect(inOneStep(text, fixes)).toBe(makeFixes(text, fixes))
  })
})
