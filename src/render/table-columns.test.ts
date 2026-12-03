// @vitest-environment jsdom
import { afterEach, beforeAll, expect, it } from 'vitest'
import { allocateColumns, fitTableColumns } from './table-columns'

it('TBL-002: columns stay equal when every longest word fits its equal share', () => {
  expect(allocateColumns(600, [80, 100, 40, 99, 10, 60])).toBeUndefined()
})

it('TBL-002: a column whose longest word needs more borrows equally from the others', () => {
  expect(allocateColumns(600, [160, 40, 40, 40, 40, 40])).toEqual([160, 88, 88, 88, 88, 88])
})

it('TBL-002: a lending column never goes below its own longest word; the rest lend the difference', () => {
  const widths = allocateColumns(600, [180, 95, 40, 40, 40, 40])
  expect(widths).toEqual([180, 95, 81.25, 81.25, 81.25, 81.25])
  expect(widths?.reduce((sum, width) => sum + width, 0)).toBe(600)
})

it('TBL-002: columns fall back to equal when the longest words together do not fit', () => {
  expect(allocateColumns(600, [300, 200, 150])).toBeUndefined()
})

it('TBL-002: two columns that need more both get their longest word, from the same lenders', () => {
  expect(allocateColumns(400, [130, 120, 20, 20])).toEqual([130, 120, 75, 75])
})

// jsdom does no layout: a cell is as wide as `data-w` while drawn, and `data-min` while measured.
beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
    configurable: true,
    get(this: HTMLElement) {
      const measuring = this.closest('table')?.classList.contains('koma-table-measure')
      return Number((measuring ? this.dataset.min : this.dataset.w) ?? 0)
    },
  })
})

afterEach(() => document.body.replaceChildren())

function table(rows: [w: number, min: number, text: string][][]) {
  document.body.innerHTML = `<section class="slide"><table>${rows
    .map(
      (row, index) =>
        `<tr>${row
          .map(
            ([w, min, text]) =>
              `<${index ? 'td' : 'th'} data-w="${w}" data-min="${min}">${text}</${index ? 'td' : 'th'}>`,
          )
          .join('')}</tr>`,
    )
    .join('')}</table></section>`
  const element = document.querySelector('table')
  if (!element) throw new Error('Missing fixture')
  return element
}

const columns = (element: HTMLTableElement) =>
  [...element.querySelectorAll<HTMLTableColElement>('colgroup[data-koma-columns] > col')].map(
    (column) => column.style.width,
  )

it('TBL-002: a body cell’s long identifier widens its column on the drawn table', () => {
  const element = table([
    [
      [100, 40, 'Device'],
      [100, 30, 'T1'],
      [100, 30, 'T2'],
      [100, 30, 'T3'],
    ],
    [
      [100, 159, 'ibmq_rochester'],
      [100, 20, '42'],
      [100, 20, '17'],
      [100, 20, '3'],
    ],
  ])
  fitTableColumns(element)
  expect(columns(element)).toEqual(['40%', '20%', '20%', '20%'])
  // A later pass replaces its own widths rather than adding another group.
  fitTableColumns(element)
  expect(element.querySelectorAll('colgroup')).toHaveLength(1)
  expect(element.className).toBe('')
})

it('TBL-002: a header word counts toward its column’s minimum', () => {
  const element = table([
    [
      [100, 149, 'Measurement'],
      [100, 19, 'A'],
    ],
    [
      [100, 20, '1'],
      [100, 20, '2'],
    ],
  ])
  fitTableColumns(element)
  expect(columns(element)).toEqual(['75%', '25%'])
})

it('TBL-002: a table whose words all fit, or whose theme sets header widths, keeps its styled widths', () => {
  const fits = table([
    [
      [100, 60, 'Name'],
      [100, 60, 'Value'],
    ],
  ])
  fitTableColumns(fits)
  expect(fits.querySelector('colgroup')).toBeNull()
  const themed = table([
    [
      [150, 20, 'Name'],
      [50, 120, 'Value'],
    ],
  ])
  fitTableColumns(themed)
  expect(themed.querySelector('colgroup')).toBeNull()
})

it('TBL-002: a table whose longest words do not fit is marked, so a digit run may break there; a refit clears it', () => {
  const tight = table([
    [
      [100, 150, 'Measurement'],
      [100, 90, '98.61–98.96'],
    ],
  ])
  fitTableColumns(tight)
  expect(tight.querySelector('colgroup')).toBeNull()
  expect(tight.hasAttribute('data-koma-columns-tight')).toBe(true)
  for (const cell of tight.querySelectorAll<HTMLElement>('th')) cell.dataset.min = '40'
  fitTableColumns(tight)
  expect(tight.hasAttribute('data-koma-columns-tight')).toBe(false)
})
