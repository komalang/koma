/** CSV as plain text, without evaluating spreadsheet formulas or changing the source. */
export type CsvResult = { rows: string[][]; error?: never } | { rows?: never; error: string }

export const MAX_CSV_BYTES = 16 * 1024 * 1024
const MAX_ROWS = 10_000
const MAX_COLUMNS = 200
const MAX_CELLS = 100_000

/** Read delimited UTF-8 text, including quoted delimiters, escaped quotes and line breaks. */
export function readCsv(source: string, delimiter: ',' | '\t' = ','): CsvResult {
  // A UTF-16 length over this bound is certainly too large in UTF-8; callers must also enforce
  // the byte limit before decoding files. Empty files have no rows, not one empty cell.
  if (source.length > MAX_CSV_BYTES) return { error: 'CSV exceeds the size limit' }
  const input = source.startsWith('\ufeff') ? source.slice(1) : source
  if (!input) return { rows: [] }
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  let closed = false
  let start = true
  let endedRow = false
  let cells = 0
  const cell = (): boolean => {
    if (row.length >= MAX_COLUMNS || ++cells > MAX_CELLS) return false
    row.push(field)
    field = ''
    start = true
    closed = false
    return true
  }
  const line = (): boolean => {
    if (!cell() || rows.length >= MAX_ROWS) return false
    rows.push(row)
    row = []
    return true
  }
  for (let i = 0; i < input.length; i++) {
    const char = input[i]
    if (quoted) {
      if (char === '"') {
        if (input[i + 1] === '"') {
          field += '"'
          i++
        } else {
          quoted = false
          closed = true
        }
      } else field += char
      endedRow = false
      continue
    }
    if (char === delimiter) {
      if (!cell()) return { error: 'CSV has too many cells or columns' }
      endedRow = false
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && input[i + 1] === '\n') i++
      if (!line()) return { error: 'CSV has too many rows, cells or columns' }
      endedRow = true
    } else if (char === '"') {
      if (!start || closed) return { error: 'Unexpected quote in CSV field' }
      quoted = true
      start = false
      endedRow = false
    } else {
      if (closed) return { error: 'Unexpected content after quoted CSV field' }
      field += char
      start = false
      endedRow = false
    }
  }
  if (quoted) return { error: 'Unclosed quoted CSV field' }
  if (!endedRow && !line()) return { error: 'CSV has too many rows, cells or columns' }
  return { rows }
}

export type CsvTableResult =
  | { headers: string[]; rows: string[][]; warnings: string[]; error?: never }
  | { headers?: never; rows?: never; warnings?: never; error: string }

/** The first row names the columns; unequal rows are padded without discarding any cell. */
export function readCsvTable(bytes: Uint8Array, delimiter: ',' | '\t' = ','): CsvTableResult {
  if (bytes.byteLength > MAX_CSV_BYTES) return { error: 'CSV exceeds the size limit' }
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return { error: 'CSV is not valid UTF-8' }
  }
  const result = readCsv(text, delimiter)
  if (!result.rows) return { error: result.error }
  const [header, ...rows] = result.rows
  if (!header) return { headers: [], rows: [], warnings: [] }
  const width = Math.max(header.length, ...rows.map((row) => row.length))
  if ((rows.length + 1) * width > MAX_CELLS) return { error: 'CSV has too many padded cells' }
  const warnings = rows.some((row) => row.length !== header.length)
    ? ['CSV rows have different column counts; missing cells are empty']
    : []
  const pad = (row: string[]) => [...row, ...Array.from({ length: width - row.length }, () => '')]
  return { headers: pad(header), rows: rows.map(pad), warnings }
}
