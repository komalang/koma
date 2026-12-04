import { describe, expect, it } from 'vitest'
import { readElementStyle, TEXT_SPACING_TRIM } from '../core/lang/css/element-style'
import { buildKomaDeck } from '../core/model/deck-build'
import { compileKomaStyle } from '../core/model/koma-style'
import { OFFICIAL_THEMES } from '../core/model/themes/official-themes'
import { readBundledCss } from './read-css.test-util'
import { renderSlide } from './slide'
import { markBracketEdges } from './text/typeset'

const START = (mark: string) => `<span data-koma-trim="start">${mark}</span>`
const END = (mark: string) => `<span data-koma-trim="end">${mark}</span>`

describe('THM-020: a fullwidth bracket at a paragraph edge', () => {
  it('marks an opening bracket that starts a paragraph, a closing one that ends it, or both', () => {
    expect(markBracketEdges('（注）と書く')).toBe(`${START('（')}注）と書く`)
    expect(markBracketEdges('これは例（注）')).toBe(`これは例（注${END('）')}`)
    expect(markBracketEdges('「引用」')).toBe(`${START('「')}引用${END('」')}`)
    for (const [open, close] of ['（）', '「」', '『』', '【】', '〔〕']) {
      expect(markBracketEdges(`${open}a${close}`)).toBe(`${START(open ?? '')}a${END(close ?? '')}`)
    }
  })

  it('leaves a bracket inside a paragraph, and other marks at its edges, as they are', () => {
    for (const html of ['前（中）後', 'a「b」c', '(ascii)', '［角］', '〈山〉', '。（', '）あ'])
      expect(markBracketEdges(html)).toBe(html)
  })

  it('finds the edge inside emphasis, a link or a formula run, but not inside a formula', () => {
    expect(markBracketEdges('<strong>（強）</strong>')).toBe(
      `<strong>${START('（')}強${END('）')}</strong>`,
    )
    expect(markBracketEdges('<a href="#x">「リンク」</a>')).toBe(
      `<a href="#x">${START('「')}リンク${END('」')}</a>`,
    )
    expect(
      markBracketEdges('約 <span class="koma-math-run"><span class="math">N</span>）</span>'),
    ).toBe(`約 <span class="koma-math-run"><span class="math">N</span>${END('）')}</span>`)
    const formula = '<span class="math"><span class="mord">（</span></span>'
    expect(markBracketEdges(formula)).toBe(formula)
    // A picture first is not a bracket first.
    expect(markBracketEdges('<img src="a.png">（注）')).toBe(`<img src="a.png">（注${END('）')}`)
  })

  it('marks only the edges asked for', () => {
    expect(markBracketEdges('（注）', { start: false, end: true })).toBe(`（注${END('）')}`)
    expect(markBracketEdges('（注）', { start: true, end: false })).toBe(`${START('（')}注）`)
  })

  it('marks the edges of paragraphs, captions, cells and titles as drawn, and of nothing else', () => {
    const deck = buildKomaDeck(
      [
        '===',
        'lang: ja',
        '===',
        '[title: 「題」の例]',
        '[main:',
        '  （始め）だけ',
        '',
        '  終わり（だけ）',
        '',
        '  （両方）',
        '',
        '  途中の（括弧）は変えない',
        '',
        '  | （セル） |',
        '  | --- |',
        '  | a |',
        ']',
      ].join('\n'),
    )
    const slide = deck.slides[0]
    if (!slide) throw Error('Missing slide')
    const html = renderSlide(slide)
    expect(html).toContain(`${START('「')}題」の例`)
    expect(html).toContain(`${START('（')}始め）だけ`)
    expect(html).toContain(`終わり（だけ${END('）')}`)
    expect(html).toContain(`${START('（')}両方${END('）')}`)
    expect(html).toContain('途中の（括弧）は変えない')
    expect(html).toContain(`${START('（')}セル${END('）')}`)
    expect(html.match(/data-koma-trim/g)).toHaveLength(7)
  })
})

describe('THM-020: text-spacing-trim as a Koma CSS declaration', () => {
  it('takes the CSS Text 4 words in an element style, with the custom property beside it', () => {
    for (const word of TEXT_SPACING_TRIM) {
      const read = readElementStyle(`text-spacing-trim: ${word}`)
      expect(read.problems, word).toEqual([])
      expect(read.css).toBe(`text-spacing-trim:${word};--koma-text-spacing-trim:${word}`)
    }
    expect(readElementStyle('text-spacing-trim: inherit').problems).toEqual([])
    for (const value of ['bogus', 'trim-both trim-start', '2px'])
      expect(readElementStyle(`text-spacing-trim: ${value}`)).toEqual({
        css: '',
        problems: ['Invalid element style value: text-spacing-trim'],
      })
  })

  it('carries each declaration of a deck or theme in the custom property, important or not', () => {
    const deck = compileKomaStyle(
      'page { text-spacing-trim: normal } box { text-spacing-trim: trim-start !important }',
      'p1',
    )
    expect(deck.problems).toEqual([])
    expect(deck.css).toContain('text-spacing-trim:normal;--koma-text-spacing-trim:normal')
    expect(deck.css).toContain(
      'text-spacing-trim:trim-start!important;--koma-text-spacing-trim:trim-start!important',
    )
    const theme = compileKomaStyle('page { text-spacing-trim: trim-both }', 'plain', 'theme')
    expect(theme.css).toContain('text-spacing-trim:trim-both;--koma-text-spacing-trim:trim-both')
  })

  it('has the three official themes trim both edges on a Japanese page', () => {
    for (const [name, source] of Object.entries(OFFICIAL_THEMES))
      expect(source, name).toMatch(/\n {2}page \{\n[^}]*--koma-ja-text-spacing-trim: trim-both;/)
    const css = readBundledCss(new URL('./slide.css', import.meta.url))
    // A Japanese page alone takes the theme's word, unweighted, so a deck's CSS sets its own.
    expect(css).toContain(
      ':where(.slide:lang(ja)) {\n  text-spacing-trim: var(--koma-ja-text-spacing-trim, normal);\n  --koma-text-spacing-trim: var(--koma-ja-text-spacing-trim, normal);\n}',
    )
    // The stand-in trims only where the browser does not know the word.
    for (const word of ['trim-start', 'trim-both', 'trim-all'])
      expect(css).toContain(
        `@supports not (text-spacing-trim: ${word}) {\n  @container style(--koma-text-spacing-trim: ${word}) {`,
      )
    expect(css.match(/margin-inline-(?:start|end): -0\.5em/g)).toHaveLength(5)
  })
})
