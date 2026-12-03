import fc from 'fast-check'
import { expect, it } from 'vitest'
import { readCsv, readCsvTable } from './csv'

it('reads quoted commas, escaped quotes and embedded CRLF without touching the text', () => {
  const source = '\ufeffname,value,note\r\n"A, B",3,"first\r\nsecond"\r\n"C""D",,plain\r\n'
  expect(readCsv(source)).toEqual({
    rows: [
      ['name', 'value', 'note'],
      ['A, B', '3', 'first\r\nsecond'],
      ['C"D', '', 'plain'],
    ],
  })
  expect(source.startsWith('\ufeff')).toBe(true)
})

it('keeps empty and uneven rows and never interprets formulas as code', () => {
  expect(readCsv('')).toEqual({ rows: [] })
  expect(readCsv('a,b,\n\n=1+2\n')).toEqual({ rows: [['a', 'b', ''], [''], ['=1+2']] })
  expect(readCsv('a\rb\nc\r\n')).toEqual({ rows: [['a'], ['b'], ['c']] })
})

it('reports incomplete or invalid quoting without producing a partial table', () => {
  for (const source of ['"unfinished', 'ab"cd', '"quoted"tail']) {
    const result = readCsv(source)
    expect(result.error).toBeTruthy()
    expect(result.rows).toBeUndefined()
  }
})

it('enforces row, column and total-cell bounds before a table reaches rendering', () => {
  expect(readCsv(`${'x,'.repeat(200)}x`).error).toContain('columns')
  expect(readCsv('x\n'.repeat(10_001)).error).toContain('rows')
  expect(readCsv(`${'x,'.repeat(199)}x\n`.repeat(501)).error).toContain('cells')
})

it('decodes UTF-8 strictly and uses the first row as headers without losing uneven cells', () => {
  const bytes = new TextEncoder().encode('name,value\nA,1,extra\nB\n')
  expect(readCsvTable(bytes)).toEqual({
    headers: ['name', 'value', ''],
    rows: [
      ['A', '1', 'extra'],
      ['B', '', ''],
    ],
    warnings: ['CSV rows have different column counts; missing cells are empty'],
  })
  expect(readCsvTable(new Uint8Array([0xc3, 0x28])).error).toContain('UTF-8')
})

it('round-trips arbitrary quoted cells without interpreting markup or formulas', () => {
  const alphabet = ['a', 'あ', ',', '"', '\r', '\n', ' ', '<', '>', '=', '+']
  const cell = fc.array(fc.constantFrom(...alphabet), { maxLength: 25 }).map((xs) => xs.join(''))
  const rows = fc.array(fc.array(cell, { minLength: 1, maxLength: 5 }), {
    minLength: 1,
    maxLength: 8,
  })
  fc.assert(
    fc.property(rows, (input) => {
      const encoded = input
        .map((row) => row.map((field) => `"${field.replaceAll('"', '""')}"`).join(','))
        .join('\r\n')
      expect(readCsv(encoded)).toEqual({ rows: input })
    }),
    { numRuns: 500 },
  )
})

it('does not silently accept an oversized or structurally malformed file', () => {
  expect(readCsvTable(new Uint8Array(16 * 1024 * 1024 + 1)).error).toContain('size')
  expect(readCsv('a,"closed" trailing')).toEqual({
    error: 'Unexpected content after quoted CSV field',
  })
  expect(readCsv('"",')).toEqual({ rows: [['', '']] })
})

it('reads TSV with quoted tabs, line breaks, escaped quotes and unequal rows', () => {
  const bytes = new TextEncoder().encode('Name\tValue\r\n"A\tB"\t"line\n""two"""\r\nC\r\n')
  expect(readCsvTable(bytes, '\t')).toEqual({
    headers: ['Name', 'Value'],
    rows: [
      ['A\tB', 'line\n"two"'],
      ['C', ''],
    ],
    warnings: ['CSV rows have different column counts; missing cells are empty'],
  })
})
