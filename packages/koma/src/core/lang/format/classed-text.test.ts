import { describe, expect, it } from 'vitest'
import { largeDeck } from '../../../../../../tests/fixtures/large-deck'
import { applyChanges, formatKoma } from '../format'
import { readText } from '../text'
import { tokenize } from '../tokens'
import { type Child, type Node, walk } from '../tree'
import { bracedDecks, classedSpans } from './classed-text.test-util'

/** The inlines of the first paragraph of the first element. */
function inlines(body: string): Child[] {
  const read = readText(`[main: ${body}]\n`)
  let found: Child[] | undefined
  walk(read.tree, (n) => {
    if (!found && n.head === 'p') found = n.children
    return undefined
  })
  return found ?? []
}

/** Inlines without where they were written, `span` written as `span.a.b(…)`. */
function shape(children: readonly Child[]): string {
  return children
    .map((c) => {
      if (typeof c === 'string') return c
      const classes = c.attrs.find(([key]) => key === 'class')?.[1]
      const named =
        c.head === 'span' && classes?.type === 'string'
          ? `.${classes.value.replaceAll(' ', '.')}`
          : ''
      return `${c.head}${named}(${shape(c.children)})`
    })
    .join('')
}

const read = (body: string) => shape(inlines(body))

it('LANG-011 LANG-032: retired brace attributes stay literal with or without a name', () => {
  for (const written of ['{.tag: new}', '{span.tag.red: new}', '｛．tag：新しい｝']) {
    expect(read(written)).toBe(written)
    expect(readText(`[main: ${written}]\n`).findings).toEqual([])
    const source = `\ufeff[main:\r\n  a ${written} b\r\n]\r\n`
    expect(applyChanges(source, formatKoma(source).changes)).toBe(source)
  }
})

// The language's own decks and a thesis-sized fixture; KomaDocs' samples and the language site's
// are checked on its side (packages/koma/src/cli/repository-decks.test.ts).
describe("LANG-011: braces in the language's decks are not misread", () => {
  const sources: [string, string][] = [
    ...bracedDecks(['examples']),
    ['thesis-sized fixture', largeDeck().source],
  ]

  it('finds decks with braces to check', () => {
    expect(sources.length).toBeGreaterThan(50)
    expect(sources.filter(([, source]) => source.includes('{')).length).toBeGreaterThan(5)
  })

  it.each(sources)('%s reads no text with classes and says nothing of it', (_, source) => {
    expect(classedSpans(source)).toEqual([])
  })
})

describe('LANG-011: Pandoc-shaped inline attributes', () => {
  it('retains Markdown, classes, styles and exact source ranges', () => {
    const styled = '[**字😀**]{.chip .underline style="font-weight: normal; color: #234080"}'
    const source = `[main: a ${styled} b]\r\n`
    let span: Node | undefined
    walk(readText(source).tree, (n) => {
      if (n.head === 'span') span = n
      return undefined
    })
    expect(span?.attrs).toEqual([
      ['class', { type: 'string', value: 'chip underline' }],
      ['style', { type: 'string', value: 'font-weight: normal; color: #234080' }],
    ])
    expect(span && shape(span.children)).toBe('strong(字😀)')
    expect(span?.at && source.slice(span.at.from, span.at.to)).toBe(styled)
    expect(span?.at?.body && source.slice(span.at.body.from, span.at.body.to)).toBe('**字😀**')
    expect(
      tokenize(source).some((t) => t.tag === 'attr-name' && source.slice(t.from, t.to) === 'style'),
    ).toBe(true)
  })

  it('preserves unsupported styles and leaves links, footnotes and reserved attributes distinct', () => {
    const source =
      '[main: [word]{style="padding: 4px; color: red"} [link](https://example.invalid) [^note] [text][ref] [keep]{#id}]\n'
    const found = readText(source)
    expect(
      found.findings.some((f) => f.code === 'bad-value' && f.detail?.includes('padding')),
    ).toBe(true)
    expect(read('[word]{style="padding: 4px; color: red"}')).toBe('span(word)')
    expect(read('[link](https://example.invalid)')).toBe('link(link)')
    expect(read('[^note]{.chip}')).not.toContain('span')
    expect(read('[text][ref]{.chip}')).toBe('[text][ref]{.chip}')
    expect(read('[keep]{#id}')).toBe('[keep]{#id}')
    expect(read('{.chip: legacy}')).toBe('{.chip: legacy}')
  })
})

it('LANG-011: bracketed styles ignore quoted brackets and follow adjacent footnotes', () => {
  const source = `[main: [^note][word]{style="font-family: 'A]B'; color: red"}]\n\n[^note]: Note.\n`
  const result = readText(source)
  let styled: Node | undefined
  walk(result.tree, (n) => {
    if (n.head === 'span') styled = n
  })
  expect(styled && shape(styled.children)).toBe('word')
  expect(styled?.attrs).toEqual([
    ['style', { type: 'string', value: "font-family: 'A]B'; color: red" }],
  ])
  expect(result.findings.some((finding) => finding.code === 'unclosed-element')).toBe(false)
})

it('LANG-011: explicit baseline braces read without consuming file names, escapes or LaTeX', () => {
  expect(read('1^{st} H_{2}O file_name ~~cut~~')).toBe(
    '1span.sup(st) Hspan.sub(2)O file_name s(cut)',
  )
  expect(read(String.raw`\^{st} \_{2} x^{unclosed`)).toBe('^{st} _{2} x^{unclosed')
  expect(read('a $x^{2}$ and `a_{b}`')).toBe('a math(x^{2}) and code(a_{b})')
  expect(read('^{[st]{.mark}}')).toBe('span.sup(span.mark(st))')
})

it('LANG-011: highlight has its own inline node and source marks inside attributed text', () => {
  const written = '[==重要==]{style="font-weight: 700"} [**重要**な結果]{style="color: #b42318"}'
  expect(inlines(written)).toMatchObject([
    { head: 'span', children: [{ head: 'mark', children: ['重要'] }] },
    ' ',
    { head: 'span', children: [{ head: 'strong', children: ['重要'] }, 'な結果'] },
  ])
  expect(inlines('[重要]{.mark} {.mark: ordinary}')).toMatchObject([
    { head: 'span', children: ['重要'] },
    ' {.mark: ordinary}',
  ])
  expect(tokenize(`[main: ${written}]\n`).some((token) => token.tag === 'highlight')).toBe(true)
})

it('LANG-011: highlight accepts adjacent prose and leaves code, math and escapes alone', () => {
  expect(inlines('a==__重要__==b `==code==` $a==b$ \\==escaped==')).toMatchObject([
    'a',
    { head: 'mark', children: [{ head: 'span', children: ['重要'] }] },
    'b ',
    { head: 'code', children: ['==code=='] },
    ' ',
    { head: 'math', children: ['a==b'] },
    ' ==escaped==',
  ])
  expect(inlines('space == inside == or === triple ===')).toEqual([
    'space == inside == or === triple ===',
  ])
})
