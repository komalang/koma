// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { readCsvTable } from '../core/lang/semantics/charts/csv'
import { readWritten } from '../core/lang/text'
import { buildDeck } from '../core/model/deck'
import { readBundledCss } from './read-css.test-util'
import { renderSlide } from './slide'

// 2026-11-17, 本人決定: tables take four combinable styles, as boxes take theirs (TBL-008).
const css = readBundledCss('packages/koma/src/render/slide.css')

const render = (source: string, tables?: Parameters<typeof renderSlide>[1]) => {
  const slide = buildDeck(source, undefined).slides[0]
  if (!slide) throw new Error('Missing page')
  const host = document.createElement('div')
  host.innerHTML = renderSlide(slide, tables)
  return host
}

const TABLE =
  '  | Platform | Qubits |\n  | --- | --: |\n  | Superconducting | 105 |\n  | Trapped ion | 56 |\n'

/** The declarations of the rule written with `selector`, exactly. */
const rule = (selector: string) => {
  const at = css.indexOf(`${selector} {`)
  if (at < 0) throw new Error(`no rule ${selector}`)
  return css.slice(at, css.indexOf('}', at))
}

describe('TBL-008: table styles', () => {
  it('TBL-008: the four styles combine on one [table], read with no finding', () => {
    const source = `[table .accent .grid .striped .row-heads:\n${TABLE}]\n`
    expect(readWritten(source).findings).toEqual([])
    const element = render(source).querySelector('.koma[data-tag="table"]')
    for (const style of ['accent', 'grid', 'striped', 'row-heads'])
      expect(element?.classList.contains(style), style).toBe(true)
  })

  it('TBL-008: row-heads makes each body row’s first cell a header of its row', () => {
    const host = render(`[table .row-heads:\n${TABLE}]\n`)
    const heads = [...host.querySelectorAll('tbody th')]
    expect(heads.map((th) => th.textContent)).toEqual(['Superconducting', 'Trapped ion'])
    expect(heads.every((th) => th.getAttribute('scope') === 'row')).toBe(true)
    // Still the cell written at its row and column, so it is written on the canvas as before.
    expect(heads[0]?.getAttribute('data-row')).toBe('1')
    expect(heads[0]?.getAttribute('data-col')).toBe('0')
    expect([...host.querySelectorAll('tbody td')].map((td) => td.textContent)).toEqual([
      '105',
      '56',
    ])
    // Without it, the first column stays data.
    expect(render(`[table .grid:\n${TABLE}]\n`).querySelectorAll('tbody th')).toHaveLength(0)
  })

  it('TBL-008: row-heads heads the rows of a CSV table too', () => {
    const data = readCsvTable(
      new TextEncoder().encode('Platform,Qubits\nPhotonic,216\nAtoms,256\n'),
    )
    const host = render('[table .row-heads src=assets/q.csv: Platforms]\n', {
      tables: new Map([['assets/q.csv', data]]),
    })
    expect([...host.querySelectorAll('tbody th[scope="row"]')].map((th) => th.textContent)).toEqual(
      ['Photonic', 'Atoms'],
    )
  })

  it('TBL-008: `grid` is a table style alone, which no other rule of the page reads', () => {
    // Every `.grid` in the page's CSS is a table's, so a [table.grid] is neither laid out as a
    // grid of blocks nor spaced as a display block of its own, as a plain [table] is not.
    const uses = [...css.matchAll(/\.grid(?![\w-])/g)].map((match) =>
      css.slice(Math.max(0, (match.index ?? 0) - 24), (match.index ?? 0) + 5),
    )
    expect(uses.length).toBeGreaterThan(0)
    for (const use of uses) expect(use).toMatch(/\.koma\[data-tag="table"\]\.grid$/)
  })

  it('TBL-008: each style is drawn from the theme’s tokens, which a theme may set', () => {
    const grid = rule('.slide .koma[data-tag="table"].grid :is(th, td)')
    expect(grid).toContain('var(--koma-table-grid-width, 1px) solid')
    expect(grid).toContain('--koma-table-grid,')
    expect(grid).toContain('var(--koma-line,')
    // The grounds are the rows', so a scaled table shows no seam between its cells.
    const striped = rule('.slide .koma[data-tag="table"].striped tbody tr:nth-child(even)')
    expect(striped).toContain('--koma-table-striped,')
    expect(striped).toContain('var(--koma-background)')
    const line = rule('.slide .koma[data-tag="table"].accent table')
    expect(line).toContain('border-top: var(--koma-table-accent-width, 6px) solid')
    expect(line).toContain('var(--koma-table-accent, var(--koma-accent, var(--koma-primary)))')
    // The rule under the table takes the same colour; its width stays the table's own.
    expect(line).toContain(
      'border-bottom-color: var(--koma-table-accent, var(--koma-accent, var(--koma-primary)))',
    )
    expect(line).not.toContain('border-bottom:')
    const ground = rule('.slide .koma[data-tag="table"].accent thead tr')
    expect(ground).toContain('--koma-table-accent-header,')
    const header = rule('.slide .koma[data-tag="table"].accent thead th')
    expect(header).toContain(
      'color: var(--koma-table-accent, var(--koma-accent, var(--koma-primary)))',
    )
    expect(header).toContain('font-weight: 700')
    expect(header).toContain('text-align: center')
    expect(rule('.slide .koma[data-tag="table"].row-heads tbody th')).toContain('font-weight: 700')
    // No colour is written in the rules themselves: every one comes from a token.
    for (const body of [grid, striped, line, ground, header])
      expect(body).not.toMatch(/#[0-9a-f]{3,8}\b/i)
  })
})
