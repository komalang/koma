import { describe, expect, it } from 'vitest'
import { tableFromCells, tableFromTsv } from './table'

describe('tables from spreadsheets', () => {
  it('TBL-003: tab-separated rows become a Markdown table with a header, numbers aligned right', () => {
    expect(tableFromTsv('Method\tScore\tTime\nA\t0.91\t12 s\nB\t0.95\t30 s\n')).toBe(
      '| Method | Score | Time |\n| --- | --: | --- |\n| A | 0.91 | 12 s |\n| B | 0.95 | 30 s |\n',
    )
  })

  it('TBL-003: a pipe in a cell is escaped, Windows line ends are read, and short rows are filled', () => {
    expect(tableFromTsv('a\tb\r\nx|y\r\n')).toBe('| a | b |\n| --- | --- |\n| x\\|y |  |\n')
  })

  it('TBL-003: one row or one column is ordinary text', () => {
    expect(tableFromTsv('a\tb\tc')).toBeUndefined()
    expect(tableFromTsv('a\nb\nc\n')).toBeUndefined()
    expect(tableFromTsv('just text')).toBeUndefined()
  })

  it('TBL-003: cells from an HTML table give the same table', () => {
    expect(
      tableFromCells([
        ['Method', 'Score'],
        ['A', '-1.5e3'],
      ]),
    ).toBe('| Method | Score |\n| --- | --: |\n| A | -1.5e3 |\n')
  })
})
