import { expect, it } from 'vitest'
import { editText } from '../edit'
import { applyChange, readWritten } from '../text'
import { str } from '../tree'
import { sourceTargetsAt } from './target'

const element = '[box custom="a #tag .class": 😀é 日本語]'
const fixture = (ending: string) =>
  ['\ufeff; preserve  ', '[box #parent:', `  ${element}`, `  ${element}`, ']', '; after', ''].join(
    ending,
  )

it.each(['\n', '\r\n'])(
  'LANG-014, LANG-016: a version-bound exact range edits one anonymous nested element with %j',
  (ending) => {
    const source = fixture(ending)
    const from = source.indexOf(element)
    // Use the current reader's complete Source span, including its trailing CR.
    const target = { range: { from, to: from + element.length + (ending === '\r\n' ? 1 : 0) } }
    const result = editText({ text: source, version: 'v1' }, 'v1', target, {
      attrs: { custom: str('quoted "value" 😀') },
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const output = applyChange(source, result.change)
    expect(output).toBe(source.replace('custom="a #tag .class"', 'custom="quoted \\"value\\" 😀"'))
    expect(output.slice(0, result.change.from)).toBe(source.slice(0, result.change.from))
    expect(output.slice(result.change.from + result.change.insert.length)).toBe(
      source.slice(result.change.to),
    )
    expect(sourceTargetsAt(readWritten(source).tree, target)).toHaveLength(1)
  },
)

it('LANG-016: range targets refuse partial, invalid, moved and deleted targets without rebinding', () => {
  const source = fixture('\n')
  const from = source.indexOf(element)
  const to = from + element.length
  const op = { attrs: { custom: str('new') } }
  const doc = { text: source, version: 'v1' }
  for (const range of [
    { from: from + 1, to },
    { from, to: to - 1 },
    { from: -1, to },
    { from: NaN, to },
    { from: from + 0.5, to },
    { from: to, to: from },
    { from, to: Infinity },
    { from: 0, to: source.length },
  ])
    expect(editText(doc, 'v1', { range }, op)).toEqual({
      ok: false,
      reason: 'no-target',
    })
  const target = { range: { from, to } }
  for (const text of [`; inserted\n${source}`, source.replace(`${element}\n  `, '')]) {
    expect(editText({ text, version: 'v2' }, 'v1', target, op)).toEqual({
      ok: false,
      reason: 'stale',
    })
  }
  const removed = source.replaceAll(element, '')
  expect(editText({ text: removed, version: 'v2' }, 'v2', target, op)).toEqual({
    ok: false,
    reason: 'no-target',
  })
  expect(doc).toEqual({ text: source, version: 'v1' })
})

it('LANG-014, LANG-016: exact ranges never promote page settings or unfinished text to elements', () => {
  for (const source of ['+++\n\n[box: Text]\n', '[box: unfinished\n'])
    expect(
      editText(
        { text: source, version: 'v1' },
        'v1',
        { range: { from: 0, to: source.length } },
        { attrs: { custom: str('new') } },
      ),
    ).toEqual({ ok: false, reason: 'no-target' })
})
