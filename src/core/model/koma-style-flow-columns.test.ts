import { describe, expect, it } from 'vitest'
import { buildDeck } from './deck'
import { compileKomaStyle } from './koma-style'

const ROOT = ':where(.slide[data-koma-css="s1"])'

describe('flow columns in theme and document CSS (LYT-019, THM-032)', () => {
  it('LYT-019: the page’s columns are its own flow’s, and the page keeps the rest', () => {
    const { css, problems } = compileKomaStyle(
      'page { columns: 2; column-gap: 32px; background: #fff; }',
      's1',
    )
    expect(problems).toEqual([])
    expect(css).toContain(
      `${ROOT}:is(.koma-style-specificity,*)>.koma-page-body>.koma-page-flow{columns:2;column-gap:32px}`,
    )
    expect(css).toContain(`${ROOT}:is(.koma-style-specificity,*){background:#fff}`)
  })

  it('LYT-019: a rule for the page and elements gives the elements their columns too', () => {
    const { css } = compileKomaStyle('page, box.two { columns: 2; }', 's1')
    expect(css).toContain('>.koma-page-body>.koma-page-flow{columns:2}')
    expect(css).toMatch(/\[data-koma-classes~="two"\][^{]*\{columns:2\}/u)
  })

  it('THM-032: theme gap and row-gap reach the element’s own gap; gap stays CSS', () => {
    const { css } = compileKomaStyle('ws-sheet { row-gap: 12px; }', 'theme1', 'theme')
    expect(css).toContain('row-gap:12px')
    expect(css).toMatch(
      /:not\(\[data-flow-gap\]\)>\*,[^{]*:not\(\[data-flow-gap\]\)>\.koma-content>\*\{--koma-flow-between:12px\}/u,
    )
    const two = compileKomaStyle('box.a { gap: 8px 30px; }', 'theme1', 'theme').css
    expect(two).toContain('gap:8px 30px')
    expect(two).toContain('{--koma-flow-between:8px}')
  })

  it('THM-032: a theme’s block margins are kept and add to the gap before and after it', () => {
    const { css } = compileKomaStyle(
      'ws-problem { margin-block-end: calc(24px * 2); }\nws-key { margin: 4px 0 12px; }',
      'theme1',
      'theme',
    )
    expect(css).toContain('margin-block-end:calc(24px*2);--koma-margin-after:calc(24px*2)')
    expect(css).toMatch(/\+\*,[^{]*\+\[data-free\]\+\*\{--koma-margin-prev:calc\(24px\*2\)\}/u)
    expect(css).toContain('margin:4px 0 12px;--koma-margin-before:4px;--koma-margin-after:12px')
  })

  it('THM-032: a document’s block margins are given to the flow, its sides kept as margins', () => {
    const { css, problems } = compileKomaStyle('box.note { margin: 6px auto 10px; }', 's1')
    expect(problems).toEqual([])
    expect(css).toContain(
      '{--koma-margin-before:6px;--koma-margin-after:10px;margin-left:auto;margin-right:auto}',
    )
    expect(css).not.toMatch(/[{;]margin:/u)
  })

  it('THM-032: a margin a variable may split, a Markdown part’s, and the page’s are left as written', () => {
    expect(compileKomaStyle('box { margin: var(--m); }', 's1').css).toContain('margin:var(--m)')
    expect(compileKomaStyle('box p { margin-top: 4px; }', 's1').css).not.toContain('--koma-margin')
    expect(compileKomaStyle('page { margin-top: 4px; }', 's1').css).not.toContain('--koma-margin')
  })

  it('LYT-020: a page break in a style or the document CSS is said as bad-value, and kept', () => {
    const styled = buildDeck('[box style="break-after: right": Text]\n', undefined)
    expect(styled.findings).toContainEqual(
      expect.objectContaining({ level: 'warning', code: 'bad-value', line: 1 }),
    )
    const source = [
      '===',
      'css: |',
      '  box.a { break-inside: avoid; }',
      '  box.b { break-before: page; }',
      '===',
      '',
      '[box .b: Text]',
      '',
    ].join('\n')
    const deck = buildDeck(source, undefined)
    expect(deck.findings).toContainEqual({
      level: 'warning',
      code: 'bad-value',
      line: 4,
      detail: 'break-before: page',
    })
    expect(deck.slides[0]?.css?.document).toContain('break-before')
  })
})
