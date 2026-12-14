import { expect, it } from 'vitest'
import { applyChange, readWritten, setAttrs } from './text'
import { type Node, type Source, str, text, walk, word } from './tree'

function first(source: string): Node & { src: Source } {
  let found: Node | undefined
  walk(readWritten(source).tree, (node) => {
    if (!found && node.src && text(node, 'role') !== 'page') found = node
  })
  if (!found?.src) throw Error('No written fixture')
  return { ...found, src: found.src }
}
const source =
  '[box #old .keep constructor="extension data" toString=retained custom="a #tag .class": Original **payload**.]\n'

it('LANG-014: ID/class edits never treat inherited Object properties as attribute updates', () => {
  for (const key of ['id', 'class']) {
    const change = setAttrs(source, first(source), { [key]: str('new') })
    expect(change).not.toBeNull()
    if (!change) throw Error('Missing safe change')
    const result = applyChange(source, change)
    expect(text(first(result), 'constructor')).toBe('extension data')
    expect(text(first(result), 'toString')).toBe('retained')
    expect(result).toBe(
      source.replace(key === 'id' ? '#old' : '.keep', key === 'id' ? '#new' : '.new'),
    )
  }
})

it('LANG-004, LANG-014: CLI word values are safely quoted instead of becoming attributes or payload', () => {
  for (const key of ['id', 'class', 'custom'])
    for (const value of [
      'hello world',
      'a\tb',
      'a\nb',
      '',
      ' x ',
      'x=y z=1',
      'a"b',
      '日本 語',
      'e\u0301',
    ]) {
      const change = setAttrs(source, first(source), { [key]: word(value) })
      expect(change, `${key}=${JSON.stringify(value)}`).not.toBeNull()
      if (!change) throw Error('Missing safe change')
      const result = applyChange(source, change)
      const after = first(result)
      expect(text(after, key), result).toBe(value)
      expect(text(after, 'z'), result).toBeUndefined()
      expect(text(after, 'constructor'), result).toBe('extension data')
      expect(result.slice(after.src.body.from, after.src.body.to), result).toBe(
        'Original **payload**.',
      )
    }
})

it('LANG-014: brackets in quoted attribute values do not create new elements', () => {
  for (const key of ['id', 'class'])
    for (const make of [str, word]) {
      const value = make('a] [box #other:')
      const change = setAttrs(source, first(source), { [key]: value })
      expect(change).not.toBeNull()
      if (!change) throw Error('Missing safe change')
      const result = applyChange(source, change)
      const target = first(result)
      expect(text(target, key)).toBe('a] [box #other:')
      expect(result.slice(target.src.body.from, target.src.body.to)).toBe('Original **payload**.')
      expect(readWritten(result).findings.filter((f) => f.level === 'error')).toEqual([])
    }
})

it('LANG-014: quoted values and Unicode preserve code, links, quotes, unknown values and CRLF', () => {
  const content =
    '\uFEFF// before\r\n[box #old .keep constructor="retained" custom="a #tag .class":\r\nA [link](https://example.invalid/x?q=1).\r\n> A quote.\r\n```text\r\n[box #literal: Code]\r\n```\r\n]\r\n; after\r\n'
  for (const key of ['id', 'class'])
    for (const value of [
      'a"b',
      "a'b",
      'a\\b',
      'a.b',
      'a#b',
      'a:',
      'a=b',
      '日本-1',
      '🙂',
      'e\u0301',
      'a\nb',
    ]) {
      const before = first(content)
      const change = setAttrs(content, before, { [key]: str(value) })
      expect(change, `${key}=${JSON.stringify(value)}`).not.toBeNull()
      if (!change) throw Error('Missing safe change')
      const result = applyChange(content, change)
      const after = first(result)
      expect(text(after, key), result).toBe(value)
      expect(result.slice(after.src.body.from, after.src.body.to)).toBe(
        content.slice(before.src.body.from, before.src.body.to),
      )
      expect(result.slice(0, change.from)).toBe(content.slice(0, change.from))
      expect(result.slice(change.from + change.insert.length)).toBe(content.slice(change.to))
      expect(text(after, 'constructor')).toBe('retained')
    }
})

it('LANG-014: duplicate and incomplete existing values stay byte-for-byte unless explicitly edited', () => {
  for (const tag of [
    'box #old custom=first custom="second value"',
    'box #old custom="unfinished',
    'box #old w=wrong custom=unknown',
  ]) {
    const original = `[${tag}: Payload]\n`
    const target = first(original)
    const change = setAttrs(original, target, { id: str('new') })
    if (change) expect(applyChange(original, change)).toBe(original.replace('#old', '#new'))
    else expect(original).toBe(`[${tag}: Payload]\n`)
  }
})
