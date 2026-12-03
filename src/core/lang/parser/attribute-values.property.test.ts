import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../format'
import { meaningApartFromOrder } from '../semantics/meaning'
import { formatTagToken, readTag } from './tag'
import { readValueList, writeValueList } from './value-kinds'

const number = fc
  .tuple(fc.integer({ min: -999, max: 999 }), fc.constantFrom('', '.5', '.25'))
  .map(([n, fraction]) => `${n}${fraction}`)
const blank = fc.constantFrom('', ' ', '  ')
const word = fc.constantFrom('pi', 'e', 'end', 'fig-3')
const expression = fc.constantFrom('2 * pi', '-pi', '(1 + 2) * pi', 'sqrt(2)')
const string = fc.constantFrom('"a"', '"a: b]"', '"巣からの距離"', '"x, y"')

/** A list's items written with any blanks around the commas. */
const spaced = (items: string[], blanks: string[]) =>
  `(${items.map((item, i) => `${blanks[i] ?? ''}${item}${blanks[i + 1] ?? ''}`).join(',')})`

const items = fc.array(fc.oneof(number, word, expression, string), { minLength: 0, maxLength: 5 })

describe('LANG-037: lists read, format and read back the same', () => {
  it('LANG-037 LANG-019: any blanks around commas read as the same items, and format as (a, b)', () => {
    fc.assert(
      fc.property(items, fc.array(blank, { minLength: 6, maxLength: 6 }), (values, blanks) => {
        const written = spaced(values, blanks)
        const read = readValueList(written)
        expect('items' in read, written).toBe(true)
        if (!('items' in read)) return
        expect(read.items.map((item) => item.value)).toEqual(values)
        const standard = writeValueList(read.items)
        expect(standard).toBe(`(${values.join(', ')})`)
        // Formatting twice changes nothing more, and the tag token agrees.
        const again = readValueList(standard)
        expect('items' in again && writeValueList(again.items)).toBe(standard)
        expect(formatTagToken(`data-v=${written}`)).toBe(`data-v=${standard}`)
      }),
      { numRuns: 400 },
    )
  })

  it('LANG-036: unquoted text of any characters is kept verbatim and quoting it reads the same', () => {
    const text = fc
      .string({ minLength: 1, maxLength: 12 })
      .filter((s) => /^[^\s"[\]:\\(){]+$/u.test(s) && !/^[#.]/u.test(s))
    fc.assert(
      fc.property(text, (value) => {
        const tag = readTag(`box data-v=${value}:`, true)
        if (tag?.attrs.length !== 1) return
        const quoted = formatTagToken(`data-v=${value}`)
        const back = readTag(`box ${quoted}:`, true)
        expect(back?.attrs[0]?.[1]).toEqual(tag.attrs[0]?.[1])
      }),
      { numRuns: 300 },
    )
  })
})

describe('LANG-036 LANG-037 LANG-019: formatting a deck of mixed values settles in one pass', () => {
  it('LANG-036 LANG-037 LANG-019: one-line and many-line elements with any values format once, keeping the meaning', () => {
    const value = fc.constantFrom(
      'src=a.png',
      'src="a.png"',
      'alt=日本語',
      'f=(1-x)*x',
      'domain="-pi pi"',
      'range="0 1"',
      'crop="10%"',
      'crop=(10%,0,0)',
      'crop=(10%, 0, 0, 0',
      'widths="1 2"',
      'points="1,2 3,4"',
      'data-v=(1,2)',
      'data-v=(a b)',
      'data-v=(1, , 2)',
      'data-l=("a]", "b")',
      'label=+1',
      'from=#図1',
      'x=10%',
      'w="240px"',
      'points=((0, 0), (1, 1)',
      'data-v=("a", (1, 2)',
      'label=1.50',
    )
    const element = fc
      .tuple(
        fc.constantFrom('box', 'figure', 'curve', 'line', 'table'),
        fc.array(value, { minLength: 1, maxLength: 4 }),
        fc.constantFrom(': words]', ':]', ':\n  words\n]'),
        fc.boolean(),
      )
      .map(([name, values, end, continued]) =>
        // A tag continued on lines two spaces deeper (LANG-005), or on one line.
        continued && end !== ': words]'
          ? `[${name} ${values[0]}${values
              .slice(1)
              .map((v) => `\n  ${v}`)
              .join('')}${end}`
          : `[${name} ${values.join(' ')}${end}`,
      )
    // A table body, and a page with deck settings before it.
    const table = fc.constant('[table widths="1 2":\n  | a | b |\n  | --- | --- |\n  | 1 | 2 |\n]')
    fc.assert(
      fc.property(
        fc.array(fc.oneof({ weight: 4, arbitrary: element }, { weight: 1, arbitrary: table }), {
          minLength: 1,
          maxLength: 4,
        }),
        fc.boolean(),
        fc.constantFrom('\n', '\r\n'),
        fc.boolean(),
        (elements, front, eol, bom) => {
          const body = `${front ? '===\ntitle: Fictional\n===\n\n+++\n\n' : ''}${elements.join('\n')}\n`
          const source = `${bom ? '\uFEFF' : ''}${body.replaceAll('\n', eol)}`
          const once = applyChanges(source, formatKoma(source).changes)
          expect(applyChanges(once, formatKoma(once).changes)).toBe(once)
          expect(meaningApartFromOrder(once)).toBe(meaningApartFromOrder(source))
          expect(once.startsWith('\uFEFF')).toBe(bom)
          if (eol === '\r\n') expect(once.replaceAll('\r\n', '')).not.toContain('\n')
        },
      ),
      { numRuns: 300 },
    )
  })
})
