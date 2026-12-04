// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { readCsvTable } from '../../lang/semantics/charts/csv'
import {
  readTableWidths,
  tableWidthShares,
  writeTableWidths,
} from '../../lang/semantics/tables/table-widths'
import { readWritten } from '../../lang/text'
import { buildDeck } from '../deck'
import { tableReferences } from './table-resources'
import { tableProblems } from './table-validation'

const wrapped = (widths: string) =>
  `[table widths=${widths}:\n  | Name | Value |\n  | --- | --- |\n  | A | 3 |\n]\n`

const widthFindings = (source: string) =>
  readWritten(source).findings.filter((f) => f.code === 'bad-value' && f.detail === 'widths')

describe('TBL-007: widths', () => {
  it('reads positive ratios, one for each column', () => {
    expect(readTableWidths('1 3 2')).toEqual([1, 3, 2])
    expect(readTableWidths(' 0.5  1.5 ')).toEqual([0.5, 1.5])
    expect(tableWidthShares('1 3', 2)).toEqual([0.25, 0.75])
  })

  it('reads nothing from a zero, a negative, a word, a unit or no number', () => {
    for (const value of ['0 1', '-1 2', 'a b', '1px 2', '', '  ', '1,2'])
      expect(readTableWidths(value), value).toBeUndefined()
  })

  it('gives no shares when the count is not the number of columns', () => {
    expect(tableWidthShares('1 2 3', 2)).toBeUndefined()
    expect(tableWidthShares('1', 2)).toBeUndefined()
  })

  it('writes ratios as short decimals', () => {
    expect(writeTableWidths([55, 45])).toBe('55 45')
    expect(writeTableWidths([1, 2.5, 1 / 3])).toBe('1 2.5 0.33')
  })

  it('a Markdown table wrapped alone in [table] is text, not a reference, and is not said', () => {
    const source = wrapped('(1, 3)')
    expect(readWritten(source).findings).toEqual([])
    expect(tableReferences(readWritten(source).tree)).toEqual([])
    expect(tableProblems(buildDeck(source, undefined).slides, new Map())).toEqual([])
  })

  it('says widths that are not ratios, or do not name each column of the wrapped table', () => {
    expect(widthFindings(wrapped('(1, x)'))).toHaveLength(1)
    expect(widthFindings(wrapped('(1, 2, 3)'))).toHaveLength(1)
    expect(widthFindings(wrapped('(1)'))).toHaveLength(1)
    expect(widthFindings('[table src="assets/r.csv" widths=(0, 1): Caption]\n')).toHaveLength(1)
  })

  it('counts a CSV table’s columns where the CSV is read (koma check --layout)', () => {
    const deck = buildDeck('[table src="assets/r.csv" widths=(1, 2, 3): Caption]\n', undefined)
    expect(widthFindings('[table src="assets/r.csv" widths=(1, 2, 3): Caption]\n')).toEqual([])
    const two = readCsvTable(new TextEncoder().encode('a,b\n1,2\n'))
    expect(tableProblems(deck.slides, new Map([['assets/r.csv', two]]))).toMatchObject([
      { level: 'warning', code: 'bad-value' },
    ])
    const three = readCsvTable(new TextEncoder().encode('a,b,c\n1,2,3\n'))
    expect(tableProblems(deck.slides, new Map([['assets/r.csv', three]]))).toEqual([])
  })

  // 2026-11-17, 本人決定: the paragraph before the table is its caption, no longer refused.
  it('a table with a caption before its Markdown table is wrapped, with no reference', () => {
    const source =
      '[table widths=(1, 1):\n  Measurements\n\n  | Name | Value |\n  | --- | --- |\n  | A | 3 |\n]\n'
    expect(tableReferences(readWritten(source).tree)).toEqual([])
  })
})
