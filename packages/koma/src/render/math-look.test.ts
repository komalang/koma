import { describe, expect, it } from 'vitest'
import { mathLookKey, mathLookOf } from './math/math-engine'
import { mathRendererFor } from './math/math-renderer'

const glyphs = (markup: string) => [...markup.matchAll(/data-c="([^"]+)"/g)].map(([, c]) => c)
const rule = (markup: string) => Number(/<rect [^>]*height="([\d.]+)"/.exec(markup)?.[1])

describe('RND-003: a formula drawn for the text it sits in', () => {
  it('keeps a formula drawn on its own as it was', async () => {
    for (const font of ['stix2', 'fira'] as const) {
      const draw = mathRendererFor(font)
      const alone = await draw({ tex: String.raw`\text{b} + x`, display: false })
      expect(glyphs(alone.markup)).toEqual(['62', '2B', '1D465'])
    }
  })

  it('sets words in a serif math font in its own sans letters in sans text, and leaves variables', async () => {
    const draw = mathRendererFor('stix2')
    const sans = await draw({
      tex: String.raw`\text{b} + x + \mathrm{b}`,
      display: false,
      look: { bold: false, face: 'sans' },
    })
    expect(glyphs(sans.markup)).toEqual(['1D5BB', '2B', '1D465', '2B', '62'])
    // A sans math font's words are already sans.
    const fira = await mathRendererFor('fira')({
      tex: String.raw`\text{b}`,
      display: false,
      look: { bold: false, face: 'sans' },
    })
    expect(glyphs(fira.markup)).toEqual(['62'])
  })

  it.each(['stix2', 'newcm', 'fira'] as const)(
    'keeps a formula in bold text regular in %s: letters, operators, rules and roots; only its words are bold',
    async (font) => {
      const draw = mathRendererFor(font)
      const tex = String.raw`\text{b} + \frac{x}{2} + \sqrt{y} + \mathrm{b}`
      const plain = await draw({ tex, display: false, look: { bold: false, face: 'sans' } })
      const bold = await draw({ tex, display: false, look: { bold: true, face: 'sans' } })
      const word = { stix2: ['1D5BB', '1D5EF'], newcm: ['1D5BB', '1D5EF'], fira: ['62', '1D41B'] }[
        font
      ]
      // Everything but the \text word is drawn as in regular text, path for path.
      const paths = (markup: string) =>
        [...markup.matchAll(/<path data-c="([^"]+)" d="([^"]+)"/g)].slice(1).map(([, , d]) => d)
      expect(glyphs(plain.markup)[0]).toBe(word[0])
      expect(glyphs(bold.markup)[0]).toBe(word[1])
      expect(glyphs(bold.markup).slice(1)).toEqual(glyphs(plain.markup).slice(1))
      expect(glyphs(bold.markup).slice(1)).toEqual([
        '2B',
        '1D465',
        '32',
        '2B',
        '221A',
        '1D466',
        '2B',
        '62',
      ])
      expect(paths(bold.markup)).toEqual(paths(plain.markup))
      expect(rule(bold.markup)).toBe(rule(plain.markup))
    },
  )

  it('keeps what the TeX makes bold bold, and \\text words take the weight around them', async () => {
    const draw = mathRendererFor('stix2')
    const tex = String.raw`\mathbf{v} + \boldsymbol{\alpha}`
    for (const bold of [false, true]) {
      const drawn = await draw({ tex, display: false, look: { bold, face: 'sans' } })
      expect(glyphs(drawn.markup)).toEqual(['1D42F', '2B', '1D736'])
    }
    // \textbf stays bold and \textit keeps its slope, in the bold sans letters.
    const words = await draw({
      tex: String.raw`\textbf{b}\textit{b}`,
      display: false,
      look: { bold: true, face: 'sans' },
    })
    expect(glyphs(words.markup)).toEqual(['1D5EF', '1D657'])
    const regular = await draw({
      tex: String.raw`\textbf{b}\textit{b}`,
      display: false,
      look: { bold: false, face: 'sans' },
    })
    expect(glyphs(regular.markup)).toEqual(['1D5EF', '1D623'])
  })

  it('names a look in one attribute value and reads it back', () => {
    expect(mathLookKey({ bold: true, face: 'sans' })).toBe('bold sans')
    expect(mathLookKey({ bold: false, face: 'serif' })).toBe('serif')
    expect(mathLookKey(undefined)).toBe('')
    expect(mathLookOf('bold sans')).toEqual({ bold: true, face: 'sans' })
    expect(mathLookOf('serif')).toEqual({ bold: false, face: 'serif' })
    expect(mathLookOf('')).toBeUndefined()
  })
})
