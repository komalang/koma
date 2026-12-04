import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { readKomaTheme } from './koma-theme'
import { pagePadding, THEME_PADDING, themePadding } from './page-padding'

const slide = { width: 1920, height: 1080 }
const round = (sides: readonly number[]) => sides.map((n) => Number(n.toFixed(3)))
const at = (sheets: string[], layout = 'content', classes: string[] = []) =>
  round(pagePadding({ kind: 'slide', size: slide, layout, classes, sheets }))
/** The slide kind's own: 96px above and below, 120px at the sides. */
const KIND = [8.889, 6.25, 8.889, 6.25]

describe('LANG-008: the page flows inside its padding, which CSS sets', () => {
  it('a side no rule sets is the page kind’s own', () => {
    expect(at([])).toEqual(KIND)
    const poster = { width: 3200, height: 1600 }
    expect(
      pagePadding({ kind: 'poster', size: poster, layout: 'blank', classes: [], sheets: [] }),
    ).toEqual([10, 5, 10, 5])
  })

  it('page { padding } sets every layout’s, in % of the page or in px', () => {
    for (const layout of ['cover', 'content', 'blank'])
      expect(at(['page { padding: 10% 5% 20% 108px }'], layout)).toEqual([10, 5, 20, 5.625])
    expect(at(['page { padding: 0; padding-top: 216px }'])).toEqual([20, 0, 0, 0])
  })

  it('@layout name { page { padding-top } } sets that layout’s only, over page', () => {
    const css = 'page { padding-top: 5% } @layout content { page { padding-top: 30% } }'
    expect(at([css], 'content')[0]).toBe(30)
    expect(at([css], 'blank')[0]).toBe(5)
  })

  it('a page’s class and its own CSS take part as CSS weighs them', () => {
    const deck = 'page.wide { padding-left: 1% } page { padding-left: 2% }'
    expect(at([deck])[3]).toBe(2)
    expect(at([deck], 'content', ['wide'])[3]).toBe(1)
    expect(at([deck, 'page { padding-left: 3% }'])[3]).toBe(3)
    expect(at(['page { padding-left: 4% !important }', 'page { padding-left: 3% }'])[3]).toBe(4)
  })

  it('the page kind’s tokens move the sides no rule sets', () => {
    expect(at(['page { --koma-padding-block: 54px; padding-left: 10% }'])).toEqual([5, 6.25, 5, 10])
    expect(at(['page { padding-top: var(--koma-padding-inline) }'])[0]).toBe(11.111)
    // What needs a browser to measure leaves the side as the kind's.
    expect(at(['page { padding-top: calc(10% + 4px) }'])).toEqual(KIND)
  })

  it('THM-011: a theme’s padding comes first; its layout rule weighs over a deck’s page rule', () => {
    const theme = themePadding(
      'page { padding-left: 6%; padding-right: 6% } @layout content { page { padding-top: 35% } }',
      slide,
    )
    expect(theme).toEqual({ '*': [-1, 6, -1, 6], content: [35, -1, -1, -1] })
    const themed = (sheets: string[], layout = 'content') =>
      round(pagePadding({ kind: 'slide', size: slide, layout, classes: [], sheets, theme }))
    expect(themed([])).toEqual([35, 6, 8.889, 6])
    expect(themed([], 'blank')).toEqual([8.889, 6, 8.889, 6])
    expect(themed(['page { padding: 1% }'])).toEqual([35, 1, 1, 1])
    expect(themed(['@layout content { page { padding-top: 40% } }'])[0]).toBe(40)
  })

  it('THM-011: each built-in theme flows the page from its padding alone, the same on every layout', () => {
    const expected = { default: [30, 5], talk: [31, 7], report: [18.2, 3.5] }
    for (const [name, [top, side]] of Object.entries(expected)) {
      const theme = readKomaTheme(
        readFileSync(`packages/koma/src/core/themes/${name}/theme.koma`, 'utf8'),
      )
      // Only the sides: no layout moves the flow under its heading (LANG-008).
      expect(theme.komaLayouts[THEME_PADDING], name).toEqual({ '*': [-1, side, -1, side] })
      const flow = (layout: string) =>
        round(
          pagePadding({
            kind: 'slide',
            size: slide,
            layout,
            classes: [],
            sheets: [],
            theme: theme.komaLayouts[THEME_PADDING],
          }),
        )
      for (const layout of ['cover', 'content', 'section', 'blank'])
        expect(flow(layout), `${name} ${layout}`).toEqual([KIND[0], side, KIND[2], side])
      // The body frame still begins under the heading; the flow does not follow it.
      expect(theme.komaLayouts.content?.main?.slice(0, 2), name).toEqual([side, top])
    }
  })
})
