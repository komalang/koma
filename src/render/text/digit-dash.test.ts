import { expect, it } from 'vitest'
import { renderCsvTable } from '../csv-table'
import { keepDigitRuns } from './digit-dash'

const strip = (html: string) => html.replace(/<[^>]+>/g, '')

it('TBL-002: a dash between digits keeps the run whole, for each dash that breaks', () => {
  for (const dash of ['–', '-', '‐', '‑', '‒'])
    expect(keepDigitRuns(`98.61${dash}98.96`)).toBe(
      `<span class="koma-digit-run">98.61${dash}98.96</span>`,
    )
  expect(keepDigitRuns('pp. 12–15 and 2024-11-13')).toBe(
    'pp. <span class="koma-digit-run">12–15</span> and <span class="koma-digit-run">2024-11-13</span>',
  )
})

it('TBL-002: dashes that are not between digits, and the text itself, are left as written', () => {
  for (const text of ['A–B', '98.61 – 98.96', '–5', '5–', 'x-1', 'no digits'])
    expect(keepDigitRuns(text)).toBe(text)
  const text = '95% interval 98.61–98.96, 1-2-3'
  expect(strip(keepDigitRuns(text))).toBe(text)
})

it('TBL-002: a CSV table cell keeps its range whole and its characters as written', () => {
  const html = renderCsvTable({ headers: ['Interval'], rows: [['98.61–98.96']] } as never, '')
  expect(html).toContain('<td><span class="koma-digit-run">98.61–98.96</span></td>')
})
