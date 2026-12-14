// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../core/lang/format'
import { readWritten } from '../core/lang/text'
import { buildDeck } from '../core/model/deck'
import { tableProblems } from '../core/model/resources/table-validation'
import { renderSlide } from './slide'

// 2026-11-17, 本人決定: one paragraph before a wrapped table is its caption, drawn over it, and
// paragraphs after it are its notes, drawn under it (TBL-007).
const render = (source: string) => {
  const slide = buildDeck(source, undefined).slides[0]
  if (!slide) throw new Error('Missing page')
  const host = document.createElement('div')
  host.innerHTML = renderSlide(slide)
  return { slide, host }
}

it('TBL-007: a paragraph before a wrapped table is its caption, drawn over the table', () => {
  const source =
    '[table #data x=10% y=20% w=60%:\n  Measurements\n\n  | Name | Value |\n  | --- | --- |\n  | A | 3 |\n]\n'
  expect(readWritten(source).findings).toEqual([])
  const { slide, host } = render(source)
  const table = host.querySelector('[data-tag="table"] table')
  expect(table?.firstElementChild?.tagName).toBe('CAPTION')
  expect(table?.querySelector('caption')?.textContent).toBe('Measurements')
  // The caption keeps its place in the text, so it is written where it is drawn.
  expect(table?.querySelector('caption > p')?.getAttribute('data-from')).toBe(
    String(source.indexOf('Measurements')),
  )
  expect(table?.querySelector('td')?.textContent).toBe('A')
  expect(host.querySelector('[role="status"]')).toBeNull()
  expect(tableProblems([slide], new Map())).toEqual([])
  expect(slide.content.text).toBe(source)
})

it('TBL-007: paragraphs after a wrapped table are its notes, drawn under it, with no warning', () => {
  const source =
    '[table widths=(2, 1):\n  Measurements\n\n  | Name | Value |\n  | --- | --- |\n  | A | 3 |\n\n  ※ Mean of three runs\n\n  Second note\n]\n'
  expect(readWritten(source).findings).toEqual([])
  const { slide, host } = render(source)
  const element = host.querySelector('[data-tag="table"]')
  const table = element?.querySelector('table')
  expect(table?.querySelector('caption')?.textContent).toBe('Measurements')
  // The caption goes before the written widths' column group, as HTML asks.
  expect([...(table?.children ?? [])].map((child) => child.tagName).slice(0, 2)).toEqual([
    'CAPTION',
    'COLGROUP',
  ])
  const notes = table?.nextElementSibling
  expect(notes?.className).toBe('koma-table-notes')
  expect([...(notes?.children ?? [])].map((p) => p.textContent)).toEqual([
    '※ Mean of three runs',
    'Second note',
  ])
  expect(tableProblems([slide], new Map())).toEqual([])
})

it('TBL-007: a wrapped table with notes and no caption draws no caption', () => {
  const { host } = render(
    '[table:\n  | Name | Value |\n  | --- | --- |\n  | A | 3 |\n\n  ※ Note\n]\n',
  )
  expect(host.querySelector('caption')).toBeNull()
  expect(host.querySelector('.koma-table-notes')?.textContent).toBe('※ Note')
})

it('TBL-007: two paragraphs before the table, or two tables, are diagnosed and kept', () => {
  for (const source of [
    '[table:\n  One\n\n  Two\n\n  | Name | Value |\n  | --- | --- |\n  | A | 3 |\n]\n',
    '[table:\n  | A |\n  | --- |\n  | 1 |\n\n  | B |\n  | --- |\n  | 2 |\n]\n',
  ]) {
    const { slide, host } = render(source)
    expect(host.querySelector('[role="status"]')?.textContent).toContain('CSV or TSV')
    expect(tableProblems([slide], new Map())).toMatchObject([{ level: 'error' }])
    expect(slide.content.text).toBe(source)
  }
})

it('TBL-007: a CSV table draws its first paragraph as its caption and the rest as notes', () => {
  const source = '[table src="r.csv":\n  Results\n\n  ※ Mean of three runs\n]\n'
  const slide = buildDeck(source, undefined).slides[0]
  if (!slide) throw new Error('Missing page')
  const host = document.createElement('div')
  host.innerHTML = renderSlide(slide, {
    tables: new Map([['r.csv', { headers: ['A', 'B'], rows: [['1', '2']], warnings: [] }]]),
  })
  const table = host.querySelector('table.koma-csv-table')
  expect(table?.querySelector('caption')?.textContent).toBe('Results')
  expect(table?.nextElementSibling?.className).toBe('koma-table-notes')
  expect(table?.nextElementSibling?.textContent).toBe('※ Mean of three runs')
})

it('keeps warning for a missing CSV source when the table has only a caption', () => {
  const read = readWritten('[table: Missing data]\n')
  expect(
    read.findings.some((finding) => finding.code === 'bad-value' && finding.detail === 'table src'),
  ).toBe(true)
})

it('formatter keeps a captioned table and is idempotent', () => {
  const source =
    '[table x=10%:\n  Measurements\n\n  | Name | Value |\n  | --- | --- |\n  | A | 3 |\n]\n'
  const formatted = applyChanges(source, formatKoma(source).changes)
  expect(formatted).toBe(source)
  expect(formatKoma(formatted).changes).toEqual([])
})

it('TBL-007: the formatter writes one blank line between caption, table and notes', () => {
  const source =
    '[table:\n  Measurements\n  | Name | Value |\n  | --- | --- |\n  | A | 3 |\n\n\n\n  ※ Note\n]\n'
  const formatted = applyChanges(source, formatKoma(source).changes)
  expect(formatted).toBe(
    '[table:\n  Measurements\n\n  | Name | Value |\n  | --- | --- |\n  | A | 3 |\n\n  ※ Note\n]\n',
  )
  expect(formatKoma(formatted).changes).toEqual([])
  const crlf = source.replaceAll('\n', '\r\n')
  expect(applyChanges(crlf, formatKoma(crlf).changes)).toBe(formatted.replaceAll('\n', '\r\n'))
})

it('TBL-007: a Markdown table wrapped alone in [table] draws as written, with its widths', () => {
  const source = '[table widths=(2, 1):\n  | Name | Value |\n  | --- | --- |\n  | A | 3 |\n]\n'
  const slide = buildDeck(source, undefined).slides[0]
  if (!slide) throw new Error('Missing page')
  const host = document.createElement('div')
  host.innerHTML = renderSlide(slide)
  expect(host.querySelector('[role="status"]')).toBeNull()
  const table = host.querySelector('[data-tag="table"] table')
  expect(table?.hasAttribute('data-koma-widths')).toBe(true)
  // The cells keep their places in the text, so they are written on the canvas as before.
  expect(table?.querySelector('td[data-row="1"][data-col="1"]')?.textContent).toBe('3')
  const columns = [...(table?.querySelectorAll(':scope > colgroup > col') ?? [])]
  expect(columns.map((col) => (col as HTMLElement).style.width)).toEqual(['66.6667%', '33.3333%'])
  expect(tableProblems([slide], new Map())).toEqual([])
  expect(slide.content.text).toBe(source)
})

it('TBL-007: the formatter keeps a wrapped table and its widths as they are', () => {
  const source = '[table widths=(2, 1):\n  | Name | Value |\n  | --- | --- |\n  | A | 3 |\n]\n'
  expect(applyChanges(source, formatKoma(source).changes)).toBe(source)
})

it('ordinary Markdown tables within text still render as editable tables', () => {
  const source = '[main:\n  | Name | Value |\n  | --- | --- |\n  | A | 3 |\n]\n'
  const slide = buildDeck(source, undefined).slides[0]
  if (!slide) throw new Error('Missing page')
  const host = document.createElement('div')
  host.innerHTML = renderSlide(slide)
  expect(host.querySelectorAll('table th')).toHaveLength(2)
  expect(host.querySelector('table td')?.textContent).toBe('A')
  expect(tableProblems([slide], new Map())).toEqual([])
})
