import { expect, it } from 'vitest'
import { readCsvTable } from '../../lang/semantics/charts/csv'
import { buildDeck } from '../deck'
import { tableProblems } from './table-validation'

it('distinguishes absent, malformed, uneven and complete CSV snapshots', () => {
  const deck = buildDeck('[table src=assets/data.csv: Caption]\n', undefined)
  expect(tableProblems(deck.slides, undefined)).toMatchObject([{ level: 'error', page: 1 }])
  expect(
    tableProblems(deck.slides, new Map([['assets/data.csv', { error: 'invalid UTF-8' }]])),
  ).toMatchObject([{ level: 'error' }])
  const uneven = readCsvTable(new TextEncoder().encode('a,b\n1\n'))
  expect(tableProblems(deck.slides, new Map([['assets/data.csv', uneven]]))).toMatchObject([
    { level: 'warning' },
  ])
  const valid = readCsvTable(new TextEncoder().encode('a,b\n1,2\n'))
  expect(tableProblems(deck.slides, new Map([['assets/data.csv', valid]]))).toEqual([])
})

it('reports invalid paths without requesting them', () => {
  const deck = buildDeck('[table src="../private.csv": Caption]\n', undefined)
  expect(tableProblems(deck.slides, new Map())).toMatchObject([{ level: 'error' }])
})

it('diagnoses a table with no CSV or TSV source', () => {
  const empty = buildDeck('[table:]\n', undefined)
  expect(tableProblems(empty.slides, new Map())).toMatchObject([
    { level: 'error', code: 'invalid-path' },
  ])
  const missing = buildDeck('[table: Caption]\n', undefined)
  expect(tableProblems(missing.slides, new Map())).toMatchObject([
    { level: 'error', code: 'invalid-path' },
  ])
})

it('identifies the page containing a later missing reference', () => {
  const source = '[title: First]\n\n+++\n\n[table src=missing.csv: Caption]\n'
  const deck = buildDeck(source, undefined)
  expect(tableProblems(deck.slides, new Map())).toMatchObject([{ page: 2, level: 'error' }])
})

it('CHT-002: a chart reading a file says its first cell that is not a number', () => {
  const deck = buildDeck('[chart type=bar src="data.csv" x=0px y=0px w=900px:]\n', undefined)
  const read = (text: string) =>
    tableProblems(
      deck.slides,
      new Map([['data.csv', readCsvTable(new TextEncoder().encode(text))]]),
    )
  expect(read('k,v\na,1\nb,12%\n')).toMatchObject([
    { level: 'warning', code: 'chart-not-number', message: 'data.csv: row 3, column 2: 12%' },
  ])
  expect(read('k,v\na,1\nb,2\n')).toEqual([])
})

it('CHT-002: a chart file’s cell that is not a number has the body’s code', () => {
  const deck = buildDeck('[chart type=bar src="data.csv" x=0px y=0px w=900px:]\n', undefined)
  const problems = tableProblems(
    deck.slides,
    new Map([['data.csv', readCsvTable(new TextEncoder().encode('k,v\na,x\n'))]]),
  )
  expect(problems.map((p) => p.code)).toEqual(['chart-not-number'])
})
