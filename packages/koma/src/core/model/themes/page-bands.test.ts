import { describe, expect, it } from 'vitest'
import { compileKomaStyle } from '../koma-style'

const ROOT = ':where(.slide[data-koma-css="s1"])'
const WEIGHT = ':is(.koma-style-specificity,*)'

describe('page bands in theme and document CSS (THM-023, THM-024)', () => {
  it('THM-023: page-header, page-body and page-footer select the bands Koma draws in the page', () => {
    const { css, problems } = compileKomaStyle(
      'page-body { grid-template-rows: 10px minmax(0,1fr); row-gap: 4px; } page-header { min-height: 20px; } @layout content { page-footer { border-top: 1px solid; } }',
      's1',
    )
    expect(problems).toEqual([])
    expect(css).toContain(
      `${ROOT}${WEIGHT}${WEIGHT}>.koma-page-body{grid-template-rows:10px minmax(0,1fr);row-gap:4px}`,
    )
    expect(css).toContain(`${ROOT}${WEIGHT}${WEIGHT}>.koma-page-header{min-height:20px}`)
    expect(css).toContain(
      `${ROOT}[data-page-layout="content"]${WEIGHT}${WEIGHT}${WEIGHT}>.koma-page-footer{border-top:1px solid}`,
    )
  })

  it('THM-023: a band takes what fits it; moving the drawing or a look on the body is said and left out', () => {
    const { css, problems } = compileKomaStyle(
      'page-body { transform: translateY(10px); background: red; grid-template-columns: 1fr 1fr; } page-footer { translate: 4px; color: gray; }',
      's1',
      'theme',
    )
    expect(problems).toEqual([
      'transform does not apply to page-body',
      'background does not apply to page-body',
      'translate does not apply to page-footer',
    ])
    expect(css).toContain('>.koma-page-body{grid-template-columns:1fr 1fr}')
    expect(css).toContain('>.koma-page-footer{color:gray}')
  })

  it('THM-024: the footer band’s height limits, a % of the page inside its padding', () => {
    const { css } = compileKomaStyle('page-footer { max-height: 25%; min-height: 40px; }', 's1')
    expect(css).toContain(
      '>.koma-page-footer{--koma-footer-max:calc((var(--page-height,1080px) - var(--page-padding-top) - var(--page-padding-bottom))*25/100);--koma-footer-min:40px}',
    )
  })

  it('THM-023: a band takes its name alone, in a rule of its own', () => {
    for (const source of ['page-body.wide { row-gap: 1px }', 'page-footer, title { color: red }']) {
      const { css, problems } = compileKomaStyle(source, 's1', 'theme')
      expect(problems.join(' '), source).toContain('a page band takes its name alone')
      expect(css, source).not.toContain('koma-page-')
    }
  })

  it('THM-023: a grid written on page is left out (legacy-page-grid); the rest of the rule applies', () => {
    const { css, problems } = compileKomaStyle(
      '@layout content { page { display: grid; grid-template-rows: 1fr 2fr; row-gap: 3px; color: red; } }',
      's1',
    )
    expect(problems).toEqual([])
    expect(css).toContain('{color:red}')
    expect(css).not.toMatch(/display:grid|grid-template-rows|row-gap/)
  })
})
