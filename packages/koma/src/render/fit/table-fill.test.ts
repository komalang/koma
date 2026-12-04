// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { buildDeck } from '../../core/model/deck'
import { readBundledCss } from '../read-css.test-util'
import { renderSlide } from '../slide'
import { clearTableFill, fillTables, shareRows } from './table-fill'

// A [table] with a written height fills it (TBL-010, AGE-1097).
const css = readBundledCss('packages/koma/src/render/slide.css')

const TABLE = '  | Col 1 | Col 2 |\n  | --- | --- |\n  | 1 | A |\n  | 2 | B |\n  | 3 | C |\n'

const render = (source: string) => {
  const slide = buildDeck(source, undefined).slides[0]
  if (!slide) throw new Error('Missing page')
  const host = document.createElement('div')
  host.innerHTML = renderSlide(slide)
  document.body.append(host)
  return host
}

afterEach(() => document.body.replaceChildren())

const rect = (top: number, height: number) =>
  ({ top, bottom: top + height, left: 0, right: 100, width: 100, height }) as DOMRect

/**
 * Lays a `[table]` out as a browser would, with no layout of its own (jsdom): the box `box` tall,
 * the caption `caption` tall over the header row (`head`) and the body rows, each drawn at the
 * height it is given or its own, then the notes `notes` tall.
 */
function layOut(host: HTMLElement, box: number, { caption = 0, head = 40, body = 30, notes = 0 }) {
  const element = host.querySelector<HTMLElement>('.koma[data-tag="table"]')
  const table = element?.querySelector('table')
  if (!element || !table) throw new Error('Missing table')
  Object.defineProperty(element, 'clientHeight', { value: box })
  Object.defineProperty(element, 'offsetHeight', { value: box })
  element.getBoundingClientRect = () => rect(0, box)
  const rows = [...table.rows]
  const height = (row: HTMLTableRowElement) =>
    row.parentElement?.tagName === 'THEAD' ? head : Number.parseFloat(row.style.height) || body
  const top = (row: HTMLTableRowElement) =>
    caption + rows.slice(0, rows.indexOf(row)).reduce((sum, one) => sum + height(one), 0)
  for (const row of rows) row.getBoundingClientRect = () => rect(top(row), height(row))
  const tableBottom = () => caption + rows.reduce((sum, one) => sum + height(one), 0)
  table.getBoundingClientRect = () => rect(0, tableBottom())
  const after = element.querySelector<HTMLElement>('.koma-table-notes')
  if (after) after.getBoundingClientRect = () => rect(tableBottom(), notes)
  return { element, rows, tableBottom }
}

describe('TBL-010: a table with a written height fills it', () => {
  it('TBL-010: body rows share what is left evenly; a taller row keeps its own height', () => {
    expect(shareRows(300, [50, 50, 50])).toEqual([100, 100, 100])
    // The tall row keeps 140; the other two share the 160 it leaves.
    expect(shareRows(300, [50, 140, 50])).toEqual([80, 140, 80])
    // Rows that need more than there is keep their own heights: fitting is LYT-017's.
    expect(shareRows(100, [50, 60])).toEqual([50, 60])
    expect(shareRows(100, [])).toEqual([])
  })

  it('TBL-010: only a [table] with a written h= is marked to fill it', () => {
    const host = render(
      `[table x=5% y=20% w=40% h=40%:\n${TABLE}]\n[table x=55% y=20% w=40%:\n${TABLE}]\n`,
    )
    const [filled, natural] = host.querySelectorAll('.koma[data-tag="table"]')
    expect(filled?.hasAttribute('data-table-fill')).toBe(true)
    expect(natural?.hasAttribute('data-table-fill')).toBe(false)
  })

  it('TBL-010: the header keeps its height and the body rows share the rest of the box', () => {
    const host = render(`[table x=5% y=20% w=40% h=40%:\n${TABLE}]\n`)
    const { rows, tableBottom } = layOut(host, 300, { head: 40, body: 30 })
    fillTables(host)
    expect(rows.map((row) => row.style.height)).toEqual(['', '86.667px', '86.667px', '86.667px'])
    expect(tableBottom()).toBeCloseTo(300, 2)
    // Taken back before the next fitting, so the rows are measured at their own height.
    clearTableFill(host)
    expect(rows.map((row) => row.getAttribute('style'))).toEqual([null, null, null, null])
  })

  it('TBL-010: a caption and notes keep their height; the table takes what is left', () => {
    const host = render(
      `[table x=5% y=20% w=40% h=40%:\n  **Results**\n\n${TABLE}\n  Fictional data.\n]\n`,
    )
    expect(host.querySelector('table > caption')).not.toBeNull()
    expect(host.querySelector('.koma-table-notes')).not.toBeNull()
    const { rows, tableBottom } = layOut(host, 300, { caption: 30, head: 40, body: 30, notes: 20 })
    fillTables(host)
    // 300 - 30 caption - 40 header - 20 notes = 210 for three rows.
    expect(rows.slice(1).map((row) => row.style.height)).toEqual(['70px', '70px', '70px'])
    expect(tableBottom() + 20).toBeCloseTo(300, 2)
  })

  it('TBL-010: a table without h=, or one that already runs out of its box, keeps its rows', () => {
    const natural = render(`[table x=5% y=20% w=40%:\n${TABLE}]\n`)
    layOut(natural, 300, {})
    fillTables(natural)
    expect(natural.querySelectorAll('tr[style]')).toHaveLength(0)
    document.body.replaceChildren()
    const full = render(`[table x=5% y=20% w=40% h=10%:\n${TABLE}]\n`)
    layOut(full, 100, { head: 40, body: 30 })
    fillTables(full)
    expect(full.querySelectorAll('tr[style]')).toHaveLength(0)
  })

  it('TBL-010: a filled table centres its cells’ text, at the weight of the cells’ own rule', () => {
    expect(css).toMatch(
      /\.slide :where\(\.koma\[data-tag="table"\]\[data-table-fill\]\) :is\(th, td\) \{\s*vertical-align: middle;/,
    )
  })
})
