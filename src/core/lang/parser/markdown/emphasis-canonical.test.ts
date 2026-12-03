import fc from 'fast-check'
import { expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../../format'
import { meaning } from '../../semantics/meaning'
import { readWritten } from '../../text'
import { node, str, text, walk } from '../../tree'
import { type InlineSpan, parseInline } from './markdown'

it('LANG-011: asterisks work next to English and Japanese letters', () => {
  expect(parseInline('a*word*b')).toEqual(['a', node('em', [], ['word']), 'b'])
  expect(parseInline('前**重要**後')).toEqual(['前', node('strong', [], ['重要']), '後'])
  expect(parseInline('file_name')).toEqual(['file_name'])
})
it('LANG-019: generated emphasis preserves meaning and formatting reaches a fixed point', () => {
  fc.assert(
    fc.property(
      fc.array(
        fc.constantFrom(
          'alpha',
          '日本語',
          '、',
          '.',
          ' ',
          '`_code_`',
          '$x_i$',
          '[link](https://example.invalid/a_b)',
        ),
        { minLength: 1, maxLength: 8 },
      ),
      fc.constantFrom('*', '**', '***', '__'),
      (words, mark) => {
        const source = `[main: ${mark}${words.join(' ')}${mark}]\n`
        const formatted = applyChanges(source, formatKoma(source).changes)
        expect(meaning(formatted)).toBe(meaning(source))
        expect(formatKoma(formatted).changes).toEqual([])
      },
    ),
    { numRuns: 100 },
  )
})
it('LANG-019: unfinished elements protect emphasis until the next page', () => {
  const source = '[main:\n  __bold__\n'
  expect(applyChanges(source, formatKoma(source).changes)).toBe(source)
  const pages = `${source}
+++

[box: __safe__]
`
  const formatted = applyChanges(pages, formatKoma(pages).changes)
  expect(formatted.startsWith(source)).toBe(true)
  expect(formatted).toContain('__safe__')
  expect(formatKoma(formatted).changes).toEqual([])
})
it('LANG-019: selection formatting leaves unrelated elements and authored attributes alone', () => {
  const source = '[box future="__keep__ value": _first_]\n[box: __second__]\n'
  const formatted = applyChanges(source, formatKoma(source, { from: 3, to: 3 }).changes)
  expect(formatted).toContain('future="__keep__ value"')
  expect(formatted).toContain('_first_')
  expect(formatted).toContain('[box: __second__]')
  expect(meaning(formatted)).toBe(meaning(source))
})

it('LANG-011: Koma underline and legacy bold read the same source in their own dialects', () => {
  const source = '[main: A [__word__]{.chip} and H_{2}O]\n'
  const marked = (mode: 'legacy' | 'underline') => {
    const styles: string[] = []
    walk(readWritten(source, mode).tree, (node) => {
      if (node.head === 'strong') styles.push(node.head)
      const classes = text(node, 'class')
      if (classes) styles.push(classes)
    })
    return styles
  }
  expect(marked('legacy')).toEqual(['chip', 'strong', 'sub'])
  expect(marked('underline')).toEqual(['chip', 'underline', 'sub'])
  expect(meaning(source, 'legacy')).toBe(
    meaning(source.replace('__word__', '**word**'), 'underline'),
  )
})

it('LANG-011: underline has exact source ranges and protects escaped, code and math input', () => {
  const spans: InlineSpan[] = []
  const source = 'a__字__b file_name \\_\\_raw\\_\\_ `__code__` $x_{__y__}$'
  const parsed = parseInline(source, spans, 0, [], false, false, 'underline')
  expect(parsed[1]).toEqual(node('span', [['class', str('underline')]], ['字']))
  expect(spans.filter(({ kind }) => kind === 'span')).toEqual([{ kind: 'span', from: 1, to: 6 }])
  expect(parsed).toContain('b file_name __raw__ ')
})
