import { describe, expect, it } from 'vitest'
import { readTag } from './tag'

describe('readTag payload boundary', () => {
  it('LANG-004, LANG-005: stops at the admitted colon without treating payload words as tag tokens', () => {
    const source = `box x=0: ${'words https://example.com/a:b [unknown] : '.repeat(100)}`
    const tag = readTag(source, true)
    expect(tag).toMatchObject({
      name: 'box',
      contentAt: 8,
      end: 7,
      colon: true,
      tokens: [
        { t: 'box', at: 0 },
        { t: 'x=0', at: 4 },
      ],
    })
    expect(readTag(source, false)).toBeNull()
  })

  it('LANG-004: quoted colons and escapes retain their raw tag tokens and unknown attribute values', () => {
    const prefix = 'box label="a: b" unknown="a\\"b" :'
    const tag = readTag(`${prefix} payload`, true)
    expect(tag).toMatchObject({ name: 'box', colon: true, contentAt: prefix.length })
    expect(tag?.tokens).toEqual([
      { t: 'box', at: 0 },
      { t: 'label="a: b"', at: 4 },
      { t: 'unknown="a\\"b"', at: 17 },
    ])
    expect(readTag(`${prefix}\t`, false)).toEqual(readTag(`${prefix}\t`, true))
  })
})

it('uses attribute schema for quoted values and preserves unknown numeric strings', () => {
  const h = readTag('box w="40%" x="0" step="2" weight="1.5" label="alpha" custom="12" :', true)
  expect(h?.problems).toEqual([])
  expect(h?.attrs).toEqual([
    ['w', { type: 'length', n: 40, unit: '%' }],
    ['x', { type: 'length', n: 0, unit: '%' }],
    ['step', { type: 'number', n: 2 }],
    ['weight', { type: 'number', n: 1.5 }],
    ['label', { type: 'word', value: 'alpha' }],
    ['custom', { type: 'string', value: '12' }],
  ])
})

it('decodes quotes once, without treating nested quotes as numeric syntax', () => {
  const h = readTag('box weight="\\"2\\"" :', true)
  expect(h?.attrs).toContainEqual(['weight', { type: 'word', value: '"2"' }])
})

it('diagnoses malformed quoted values without interpreting their contents', () => {
  const h = readTag('box note="bad\\q" w="40%" :', true)
  expect(h?.problems).toMatchObject([{ key: 'note', code: 'bad-value' }])
  expect(h?.attrs).not.toContainEqual(expect.arrayContaining(['note']))
  expect(h?.attrs).toContainEqual(['w', { type: 'length', n: 40, unit: '%' }])
})
