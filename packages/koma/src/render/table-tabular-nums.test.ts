// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { readCsvTable } from '../core/lang/semantics/charts/csv'
import { buildDeck } from '../core/model/deck'
import { compileKomaStyle } from '../core/model/koma-style'
import { readBundledCss } from './read-css.test-util'
import { renderSlide } from './slide'
import { THEME_LAYER } from './styles/theme-layer'

const slideCss = readBundledCss('packages/koma/src/render/slide.css')
const slideLayerCss = readFileSync('packages/koma/src/render/slide-layer.css', 'utf8')

/** The declarations of the rule written with `selector`, exactly. */
const rule = (selector: string) => {
  const at = slideCss.indexOf(`${selector} {`)
  if (at < 0) throw new Error(`no rule ${selector}`)
  return slideCss.slice(at, slideCss.indexOf('}', at))
}

const render = (source: string, tables?: Parameters<typeof renderSlide>[1]) => {
  const slide = buildDeck(source, undefined).slides[0]
  if (!slide) throw new Error('Missing page')
  const host = document.createElement('div')
  host.innerHTML = `<div class="slide" data-koma-css="p1">${renderSlide(slide, tables)}</div>`
  return host
}

const WRAPPED_TABLE = [
  '[table:',
  '  Measurement summary',
  '',
  '  | Metric | Value |',
  '  | --- | --: |',
  '  | Fidelity | 99.42 |',
  '  | Latency | 12.08 |',
  '',
  '  Note: averaged over 1000 trials.',
  ']',
].join('\n')

describe('TBL-001: table cells use tabular numerals', () => {
  it('TBL-001: sets tabular-nums on table cells, reaching normal, CSV, and measurement tables', () => {
    const cellRule = rule('.slide th,\n.slide td')
    expect(cellRule).toContain('font-variant-numeric: tabular-nums;')
    expect(cellRule).not.toContain('!important')

    const measureRule = rule('.slide table.koma-table-measure')
    expect(measureRule).not.toContain('font-variant-numeric')

    const host = render(WRAPPED_TABLE)
    const table = host.querySelector('table')
    expect(table).not.toBeNull()
    const cells = [...host.querySelectorAll('th, td')]
    expect(cells.length).toBe(6)
    for (const cell of cells) expect(cell.matches('.slide th, .slide td')).toBe(true)

    // The temporary measurement pass adds `.koma-table-measure` to the same table element.
    table?.classList.add('koma-table-measure')
    for (const cell of cells) expect(cell.matches('.slide th, .slide td')).toBe(true)

    const csv = readCsvTable(new TextEncoder().encode('Metric,Value\nAlpha,10.5\nBeta,2.0\n'))
    const csvHost = render('[table src=assets/m.csv: Summary]\n', {
      tables: new Map([['assets/m.csv', csv]]),
    })
    const csvCells = [...csvHost.querySelectorAll('th, td')]
    expect(csvCells.length).toBe(6)
    for (const cell of csvCells) expect(cell.matches('.slide th, .slide td')).toBe(true)
  })

  it('TBL-001 THM-001: keeps built-in tabular-nums in koma-theme so deck CSS overrides it', () => {
    expect(slideLayerCss).toContain(`@import "./slide.css" layer(${THEME_LAYER});`)

    const override = compileKomaStyle(
      'th, td { font-variant-numeric: proportional-nums; }\ntable td { font-variant-numeric: normal; }',
      'p1',
    )
    expect(override.problems).toEqual([])
    expect(override.css).not.toContain('@layer')
    expect(override.css).toContain('font-variant-numeric:proportional-nums')
    expect(override.css).toContain('font-variant-numeric:normal')

    const host = render(WRAPPED_TABLE)
    const selectors = [...override.css.matchAll(/([^{}]+)\{[^}]*font-variant-numeric:/g)].map(
      (match) => match[1]?.trim() ?? '',
    )
    expect(selectors.length).toBe(2)
    for (const th of host.querySelectorAll('th')) expect(th.matches(selectors[0] ?? '')).toBe(true)
    for (const td of host.querySelectorAll('td')) {
      expect(td.matches(selectors[0] ?? '')).toBe(true)
      expect(td.matches(selectors[1] ?? '')).toBe(true)
    }
  })

  it('TBL-001 THM-001: leaves table notes colour, margin, and numeral styling unchanged', () => {
    const notesRule = rule('.slide .koma-table-notes')
    expect(notesRule).toContain('color: var(--koma-caption-color, inherit);')
    expect(notesRule).toContain(
      'margin-top: calc(var(--koma-caption-gap) * 0.75 - var(--caption-leading) - 0.06em);',
    )
    expect(notesRule).toContain('font-size: 0.8em;')
    expect(notesRule).not.toContain('font-variant-numeric')
    expect(notesRule).not.toContain('--koma-muted')

    const host = render(WRAPPED_TABLE)
    const notes = host.querySelector('.koma-table-notes')
    const noteParagraph = host.querySelector('.koma-table-notes p')
    expect(notes).not.toBeNull()
    expect(noteParagraph).not.toBeNull()
    expect(notes?.matches('.slide th, .slide td')).toBe(false)
    expect(noteParagraph?.matches('.slide th, .slide td')).toBe(false)
    expect(notes?.closest('table')).toBeNull()
  })
})
