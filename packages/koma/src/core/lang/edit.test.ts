import { describe, expect, it } from 'vitest'
import { editText } from './edit'
import { applyChange } from './text'
import { listValue, pct } from './tree'

const TALK =
  '===\ntitle: Talk\n===\n\n+++\n\n[title: Why echoes]\n[box #memo x=60% y=70% w=30%: Check]\n\n+++\n\n[box #twice x=5% y=5% w=10%: One]\n[box #twice x=50% y=5% w=10%: Two]\n'
const doc = { text: TALK, version: 'v1' }

describe('the edit entry (ADR-0020)', () => {
  it('LANG-014: an edit on the version it was asked for comes back as the change to make', () => {
    const done = editText(doc, 'v1', { id: 'memo' }, { attrs: { y: pct(40) } })
    expect(done.ok && applyChange(TALK, done.change)).toBe(TALK.replace('y=70', 'y=40'))
    // JavaScript callers must not bypass the version requirement either.
    expect(
      editText(doc, undefined as unknown as string, { id: 'memo' }, { attrs: { y: pct(40) } }),
    ).toEqual({ ok: false, reason: 'stale' })
  })

  it('LANG-016: an edit asked for on another version is refused, never aimed again', () => {
    expect(editText(doc, 'v0', { id: 'memo' }, { attrs: { y: pct(40) } })).toEqual({
      ok: false,
      reason: 'stale',
    })
  })

  it('LANG-016: absent or empty runtime versions never authorize an edit', () => {
    const target = { id: 'memo' }
    const operation = { attrs: { y: pct(40) } }
    expect(editText({ text: TALK, version: '' }, '', target, operation)).toEqual({
      ok: false,
      reason: 'stale',
    })
    expect(
      editText(
        { text: TALK, version: undefined as unknown as string },
        undefined as unknown as string,
        target,
        operation,
      ),
    ).toEqual({ ok: false, reason: 'stale' })
  })

  it('LANG-016: a target that names no koma, or more than one, is refused', () => {
    expect(editText(doc, 'v1', { id: 'none' }, { attrs: { y: pct(40) } })).toEqual({
      ok: false,
      reason: 'no-target',
    })
    expect(editText(doc, 'v1', { id: 'twice' }, { attrs: { y: pct(40) } })).toEqual({
      ok: false,
      reason: 'ambiguous-target',
      count: 2,
    })
    expect(editText(doc, 'v1', { page: 2, name: 'box', nth: 2 }, { attrs: { y: pct(9) } }).ok).toBe(
      true,
    )
  })
})

describe('LANG-034: a figure’s picture is edited on its [image]', () => {
  it('LANG-034 LANG-014: src, alt and crop go to the [image], the rest to the figure, in one change', () => {
    const text = '+++\n\n[figure #plot x=10%:\n  [image src="a.svg":]\n  Caption\n]\n'
    const done = editText(
      { text, version: 'v1' },
      'v1',
      { id: 'plot' },
      { attrs: { x: pct(20), crop: listValue('(0, 0, 10%, 0)') } },
    )
    expect(done.ok && applyChange(text, done.change)).toBe(
      text
        .replace('x=10%', 'x=20%')
        .replace('[image src="a.svg":]', '[image src="a.svg" crop=(0, 0, 10%, 0):]'),
    )
  })
})

describe('LANG-034: the attribute writer gives a figure with no picture an [image]', () => {
  it('LANG-034 LANG-014: an empty figure becomes an [image], a captioned one holds one', () => {
    const cases: [string, string][] = [
      ['+++\n\n[figure #plot x=10%:]\n', '+++\n\n[image #plot x=10% src="a.svg":]\n'],
      [
        '+++\n\n[figure #plot x=10%: Rooms]\n',
        '+++\n\n[figure #plot x=10%:\n  [image src="a.svg":]\n  Rooms\n]\n',
      ],
    ]
    for (const [text, expected] of cases) {
      const done = editText(
        { text, version: 'v1' },
        'v1',
        { id: 'plot' },
        { attrs: { src: { type: 'string', value: 'a.svg' } } },
      )
      expect(done.ok && applyChange(text, done.change), text).toBe(expected)
    }
  })
})
