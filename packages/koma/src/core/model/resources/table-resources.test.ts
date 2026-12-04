import { expect, it } from 'vitest'
import { readWritten } from '../../lang/text'
import { csvPath, tableReferences } from './table-resources'

it('accepts only portable CSV paths relative to the document', () => {
  expect(csvPath('./assets/result.csv')).toBe('assets/result.csv')
  expect(csvPath('measurements.csv')).toBe('measurements.csv')
  expect(csvPath('./assets/measurements.TSV')).toBe('assets/measurements.TSV')
  for (const path of [
    '../private.csv',
    '/tmp/private.csv',
    'https://example.invalid/result.csv',
    'assets/%2e%2e/private.csv',
    'assets\\private.csv',
    'assets/data.txt',
    'data.csv#section',
    '.secret.csv',
    'node_modules/private.csv',
    'assets/.private/data.csv',
    '',
  ])
    expect(csvPath(path)).toBeUndefined()
})

it('reads authored table references only, leaving Markdown and fenced examples alone', () => {
  const source = [
    '[main:',
    '  | a | b |',
    '  | - | - |',
    '  | 1 | 2 |',
    '  ```koma',
    '  [table src=secret.csv: Not a request]',
    '  ```',
    '  [table src=assets/first.csv: Results]',
    '  [table src="./assets/second.csv": More]',
    '  [table src="../secret.csv": Unsafe]',
    ']',
    '',
  ].join('\n')
  const refs = tableReferences(readWritten(source).tree)
  expect(refs).toEqual([
    { path: 'assets/first.csv', line: 8 },
    { path: 'assets/second.csv', line: 9 },
    { error: 'Table source must be a local CSV or TSV path', line: 10 },
  ])
})

it('TBL-007: diagnoses two paragraphs before a wrapped table, and a CSV table holding a Markdown table', () => {
  // One paragraph before the table is its caption (2026-11-17, 本人決定); two are diagnosed.
  const captioned =
    '[table:\n  Measurements\n\n  | Name | Value |\n  | --- | --- |\n  | A | 3 |\n]\n'
  expect(tableReferences(readWritten(captioned).tree)).toEqual([])
  const inline = captioned.replace('Measurements', 'Measurements\n\n  Second')
  expect(tableReferences(readWritten(inline).tree)).toEqual([
    {
      line: 1,
      error: 'A table element requires a CSV or TSV source; Markdown tables belong in text',
    },
  ])
  const mixed = captioned.replace('[table:', '[table src=assets/other.csv:')
  expect(tableReferences(readWritten(mixed).tree)).toEqual([
    {
      line: 1,
      error: 'A table element requires a CSV or TSV source; Markdown tables belong in text',
    },
  ])
})
