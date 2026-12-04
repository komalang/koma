import { expect, it } from 'vitest'
import { importMarkdownMarks, type MarkdownDialect } from './external-markdown-marks'

it('LANG-011: CommonMark imports emphasis under its own delimiter rules', () => {
  const source = '_one_ __two__ ___three___ 前__literal__後 and `__code__`'
  expect(importMarkdownMarks(source, 'commonmark')).toBe(
    '*one* **two** ***three*** 前\\_\\_literal\\_\\_後 and `__code__`',
  )
})

it('LANG-011: GFM keeps headings, table cells, link targets and code fences distinct', () => {
  const source =
    '# __Heading__\r\n\r\nA | B\r\n--- | ---\r\n_one_ | [__two__](https://example.invalid/__url__)\r\n\r\n```sh\r\n__code__\r\n```\r\n'
  expect(importMarkdownMarks(source, 'gfm')).toBe(
    source
      .replace('__Heading__', '**Heading**')
      .replace('--- | ---', '| --- | ---')
      .replace('_one_ | [__two__]', '*one* | [**two**]'),
  )
})

it('LANG-011: only a pure Pandoc underline maps to the dedicated Koma notation', () => {
  const source =
    '[__word__]{.underline} [works]{.underline .mark} and `[code]{.underline}` $x_{__y__}$'
  expect(importMarkdownMarks(source, 'pandoc')).toBe(
    '__**word**__ [works]{.underline .mark} and `[code]{.underline}` $x_{__y__}$',
  )
  expect(importMarkdownMarks('[plain]{.underline}', 'commonmark')).toBe('[plain]\\{.underline}')
})

it('LANG-011: importing ordinary characters does not activate Koma-only inline syntax', () => {
  expect(importMarkdownMarks('log_{file} ^{literal} and {.tag: note}', 'gfm')).toBe(
    'log\\_{file} \\^{literal} and {.tag: note}',
  )
})

it('LANG-011: importing does not silently drop typography Koma cannot read', () => {
  expect(importMarkdownMarks('_**bold** italic_', 'commonmark')).toBeUndefined()
  expect(importMarkdownMarks('a~~b~~c', 'gfm')).toBeUndefined()
  expect(importMarkdownMarks('a ~~b~~ c', 'gfm')).toBe('a ~~b~~ c')
})

it('LANG-011: protected inline code still counts when checking surrounding emphasis', () => {
  expect(importMarkdownMarks('_**`x`** `y`_', 'commonmark')).toBeUndefined()
  expect(importMarkdownMarks('__`x`__', 'commonmark')).toBe('**`x`**')
})

it('LANG-003 LANG-011: literal Markdown is escaped before reading it as a Koma document', () => {
  const source = '; _important_\n\n---\n\n$x$ and # keep\n\n```text\n; untouched\n```\n'
  const expected = '\\; *important*\n\n***\n\n\\$x\\$ and # keep\n\n```text\n; untouched\n```\n'
  expect(importMarkdownMarks(source, 'commonmark')).toBe(expected)
  expect(importMarkdownMarks('; literal\n', 'commonmark')).toBe('\\; literal\n')
  expect(importMarkdownMarks('+++\n', 'commonmark')).toBeUndefined()
  expect(importMarkdownMarks('[box: visible]\n', 'commonmark')).toBeUndefined()
  expect(importMarkdownMarks('[box visible]\n\n_other_\n', 'commonmark')).toBeUndefined()
  expect(importMarkdownMarks('[box: visible\n\n_other_\n', 'commonmark')).toBeUndefined()
})

it.each(['commonmark', 'gfm', 'pandoc'])(
  'LANG-011: literal highlight delimiters remain visible when importing %s',
  (dialect) => {
    expect(importMarkdownMarks('==literal== and `==code==`', dialect as MarkdownDialect)).toBe(
      '\\=\\=literal\\=\\= and `==code==`',
    )
  },
)

it('IO-016: GFM with math keeps $…$ and $$…$$ as written and escapes a lone $', () => {
  const source = '_Mean_ $\\bar{x}_{i}$ costs $5\n\n$$\nx_{__n__}\n$$\n'
  expect(importMarkdownMarks(source, 'gfm', { math: true })).toBe(
    '*Mean* $\\bar{x}_{i}$ costs \\$5\n\n$$\nx_{__n__}\n$$\n',
  )
  expect(importMarkdownMarks('$x$', 'gfm')).toBe('\\$x\\$')
})
