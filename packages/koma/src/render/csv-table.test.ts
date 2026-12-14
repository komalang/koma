// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { readCsvTable } from '../core/lang/semantics/charts/csv'
import { buildDeck } from '../core/model/deck'
import { renderSlide } from './slide'

it('draws a single selectable table with semantic headers, caption and literal cells', () => {
  const source = '[table #result src="./assets/data.csv": **Results**]\n'
  const slide = buildDeck(source, undefined).slides[0]
  if (!slide) throw Error('missing page')
  const bytes = new TextEncoder().encode('name,value\n"<script>alert(1)</script>","a\nb"\n')
  const host = document.createElement('div')
  host.innerHTML = renderSlide(slide, {
    tables: new Map([['assets/data.csv', readCsvTable(bytes)]]),
  })
  expect(host.querySelectorAll('.koma[data-tag="table"]')).toHaveLength(1)
  expect(host.querySelector('table caption strong')?.textContent).toBe('Results')
  expect(host.querySelector('table th')?.getAttribute('scope')).toBe('col')
  expect(host.querySelector('table td')?.textContent).toBe('<script>alert(1)</script>')
  expect(host.querySelector('script')).toBeNull()
  // A line break inside a quoted field breaks the line in the cell (TBL-007).
  expect(host.querySelectorAll('table td')[1]?.innerHTML).toBe('a<br>b')
  expect(slide.content.text).toBe(source)
})

it('never substitutes an unavailable CSV with a plausible empty table', () => {
  const slide = buildDeck('[table src=assets/data.csv: Results]\n', undefined).slides[0]
  if (!slide) throw Error('missing page')
  const host = document.createElement('div')
  host.innerHTML = renderSlide(slide)
  expect(host.querySelector('table')).toBeNull()
  expect(host.querySelector('[role="status"]')?.textContent).toContain('CSV unavailable')
  const good = readCsvTable(new TextEncoder().encode('head\nvalue'))
  host.innerHTML = renderSlide(slide, { tables: new Map([['assets/data.csv', good]]) })
  expect(host.querySelector('td')?.textContent).toBe('value')
})

it('TBL-007: a CSV table draws the widths the file writes, as shares, after its caption', () => {
  const slide = buildDeck('[table src=assets/data.csv widths="1 3": Results]\n', undefined)
    .slides[0]
  if (!slide) throw Error('missing page')
  const host = document.createElement('div')
  const data = readCsvTable(new TextEncoder().encode('name,value\nA,1\n'))
  host.innerHTML = renderSlide(slide, { tables: new Map([['assets/data.csv', data]]) })
  const table = host.querySelector('table')
  expect(table?.hasAttribute('data-koma-widths')).toBe(true)
  expect(table?.children[0]?.tagName).toBe('CAPTION')
  const columns = [...(table?.querySelectorAll(':scope > colgroup > col') ?? [])]
  expect(columns.map((col) => (col as HTMLElement).style.width)).toEqual(['25%', '75%'])
})

it('TBL-007: widths that do not name every CSV column leave the columns measured', () => {
  const slide = buildDeck('[table src=assets/data.csv widths="1 3 2": Results]\n', undefined)
    .slides[0]
  if (!slide) throw Error('missing page')
  const host = document.createElement('div')
  const data = readCsvTable(new TextEncoder().encode('name,value\nA,1\n'))
  host.innerHTML = renderSlide(slide, { tables: new Map([['assets/data.csv', data]]) })
  expect(host.querySelector('table')?.hasAttribute('data-koma-widths')).toBe(false)
  expect(host.querySelector('colgroup')).toBeNull()
})
