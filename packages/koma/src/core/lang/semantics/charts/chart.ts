/**
 * Charts (CHT-001, CHT-002): a `[chart]` element's kind, data and axes, read without the DOM.
 * The data comes from one of three places: the CSV written in its body, read as a table's CSV is
 * once the structural indent is taken off; a `src` CSV or TSV file; or the formulas in `f`, read
 * as a curve's are (LANG-031). From them come the series, the axes rounded out to a step of 1, 2
 * or 5, and about five ticks each. What draws it (render, PowerPoint) reads `ChartSpec` only.
 */
import type { Finding } from '../../core'
import { attr, isElement, type Node, nodes, text } from '../../tree'
import { readCsv } from './csv'
import { type Definitions, problemText } from './formula'
import { curveFormula, curveProgram, readDomain } from './koma-curve'

export const CHART_TYPES = ['bar', 'line', 'scatter', 'pie'] as const
export type ChartType = (typeof CHART_TYPES)[number]
export const CHART_LEGENDS = ['auto', 'none', 'top', 'right', 'bottom'] as const
export type ChartLegend = (typeof CHART_LEGENDS)[number]

/** Where a chart's data comes from (CHT-001), or that none or more than one is written (CHT-002). */
type ChartSource = 'body' | 'src' | 'f' | 'none' | 'conflict'

/** What a chart element writes, read from its tag and body. */
export interface ChartRead {
  type: ChartType
  legend: ChartLegend
  xTitle?: string
  yTitle?: string
  /** The written ends of the axes, when written and readable. */
  domain?: [number, number]
  range?: [number, number]
  /** Its formulas, one per series, when its data is `f`. */
  formulas: string[]
  /** The legend's names for its formulas. */
  labels?: string[]
  src?: string
  /** The CSV written in its body, its structural indent taken off (CHT-002). */
  body: string
  source: ChartSource
  /** The data sources written, when more than one is (CHT-002). */
  written: ('body' | 'src' | 'f')[]
}

export interface ChartProblem {
  code: 'bad-value' | 'chart-not-number' | 'chart-data-conflict' | 'chart-no-data' | 'csv-uneven'
  detail: string
  /** The CSV row it is about, 1 for the header row, for a body's data. */
  row?: number
}

/** A number as a value cell holds it (CHT-002): `12`, `-0.5`, `1e3`, blanks around it free. */
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/
function cellNumber(cell: string | undefined): number | null | undefined {
  const value = (cell ?? '').trim()
  if (!value) return null
  if (!NUMBER.test(value)) return undefined
  // A value too large for a number (`1e400`) is no number either.
  const n = Number(value)
  return Number.isFinite(n) ? n : undefined
}

/** The raw CSV a chart's body holds: the text of the `pre` its body is read into. */
function bodyOf(node: Node): string {
  const pre = nodes(node).find((child) => child.head === 'pre')
  const raw = pre ? pre.children.filter((c): c is string => typeof c === 'string').join('') : ''
  return raw
}

/** The items of a list of names, each as written: a quoted one decoded. */
export function labelsOf(node: Node): string[] | undefined {
  const value = attr(node, 'labels')
  if (!value) return undefined
  if (value.type !== 'list')
    return text(node, 'labels') === undefined ? [] : [text(node, 'labels') as string]
  if (value.problem) return undefined
  return value.items.map((item) => {
    if (item.kind !== 'quotedString') return item.value
    try {
      return String(JSON.parse(item.value))
    } catch {
      return item.value
    }
  })
}

/** The formulas `f` writes, one per series, apart by `;` (CHT-001). */
export const formulasOf = (f: string | undefined): string[] =>
  (f ?? '')
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)

/** A chart element's attributes and body, and what in them cannot be read (CHT-001, CHT-002). */
export function readChart(node: Node): { chart: ChartRead; problems: ChartProblem[] } {
  const problems: ChartProblem[] = []
  const bad = (what: string) => problems.push({ code: 'bad-value', detail: `chart ${what}` })
  const writtenType = text(node, 'type')
  const type: ChartType = (CHART_TYPES as readonly string[]).includes(writtenType ?? '')
    ? (writtenType as ChartType)
    : 'line'
  if (attr(node, 'type') !== undefined && type !== writtenType) bad('type')
  const writtenLegend = text(node, 'legend')
  const legend: ChartLegend = (CHART_LEGENDS as readonly string[]).includes(writtenLegend ?? '')
    ? (writtenLegend as ChartLegend)
    : 'auto'
  if (attr(node, 'legend') !== undefined && legend !== writtenLegend) bad('legend')
  const ends = (key: 'domain' | 'range') => {
    if (attr(node, key) === undefined) return undefined
    const read = readDomain(text(node, key) ?? '')
    if (!read) bad(key)
    return read
  }
  const domain = ends('domain')
  const range = ends('range')
  const f = attr(node, 'f') === undefined ? undefined : (text(node, 'f') ?? '')
  const formulas = formulasOf(f)
  if (f !== undefined && formulas.length === 0) bad('f')
  const srcWritten = attr(node, 'src') !== undefined
  const src = text(node, 'src')
  // A chart reads a CSV or TSV file of the deck's folder, as a table does (CHT-001).
  if (srcWritten && !/\.(?:csv|tsv)$/i.test(src?.trim() ?? '')) bad('src')
  const body = bodyOf(node)
  const written: ('body' | 'src' | 'f')[] = []
  if (body.trim()) written.push('body')
  if (srcWritten) written.push('src')
  if (f !== undefined) written.push('f')
  const source: ChartSource =
    written.length > 1 ? 'conflict' : written.length === 1 ? (written[0] as ChartSource) : 'none'
  if (source === 'conflict')
    problems.push({ code: 'chart-data-conflict', detail: written.join(', ') })
  // A formula draws a line; the other kinds draw a table's values (CHT-001).
  if (source === 'f' && attr(node, 'type') !== undefined && type !== 'line') bad('type')
  const labels = labelsOf(node)
  if (attr(node, 'labels') !== undefined && (source !== 'f' || labels === undefined)) bad('labels')
  const xTitle = text(node, 'x-title')
  const yTitle = text(node, 'y-title')
  return {
    chart: {
      type,
      legend,
      ...(xTitle === undefined ? {} : { xTitle }),
      ...(yTitle === undefined ? {} : { yTitle }),
      ...(domain ? { domain } : {}),
      ...(range ? { range } : {}),
      formulas,
      ...(labels ? { labels } : {}),
      ...(src ? { src } : {}),
      body,
      source,
      written,
    },
    problems,
  }
}

/** A table of a chart's data: its header row and the rows under it, padded to one width. */
export interface ChartTable {
  headers: string[]
  rows: string[][]
}

/** A chart's body as CSV (CHT-002), read as a table's CSV is; its problems by name. */
export function readChartCsv(body: string): { table?: ChartTable; problems: ChartProblem[] } {
  const read = readCsv(body)
  if (!read.rows) return { problems: [{ code: 'bad-value', detail: `chart data: ${read.error}` }] }
  // A blank line is no row of data; a row of empty cells (`,`) is one, its points missing, so
  // the format pane's table shows it and can write in it (CHT-006).
  const rows = read.rows.filter((row) => row.length > 1 || (row[0] ?? '').trim() !== '')
  const [headers, ...rest] = rows
  if (!headers) return { problems: [] }
  const width = Math.max(headers.length, ...rest.map((row) => row.length))
  const pad = (row: string[]) => [...row, ...Array.from({ length: width - row.length }, () => '')]
  const problems: ChartProblem[] = rest.some((row) => row.length !== headers.length)
    ? [
        {
          code: 'csv-uneven',
          detail: 'CSV rows have different column counts; missing cells are empty',
        },
      ]
    : []
  return { table: { headers: pad(headers), rows: rest.map(pad) }, problems }
}

/** The functions a chart's formulas are, with what they need to be compiled again. */
export interface ChartFormulas {
  fns: ((x: number) => number)[]
  /** Each formula and the definitions it reaches, as written (LANG-031). */
  programs: { f: string; d: Readonly<Record<string, string>> }[]
}

/** A chart's formulas compiled with the deck's functions, or the first problem with one. */
export function compileChartFormulas(
  formulas: readonly string[],
  definitions: Definitions,
): ChartFormulas | { problem: string } {
  const fns: ((x: number) => number)[] = []
  const programs: ChartFormulas['programs'] = []
  for (const f of formulas) {
    const compiled = curveFormula(f, definitions)
    if (!('fn' in compiled)) return { problem: `${f}: ${problemText(compiled.problem)}` }
    fns.push(compiled.fn)
    programs.push(curveProgram(f, definitions))
  }
  return { fns, programs }
}

/** One series: its name, and its points, `x` the item's index on a category axis. */
export interface ChartSeries {
  name: string
  points: [number, number | null][]
}

/**
 * A table's data as a chart reads it (CHT-001, CHT-002): its items or the name of its x column,
 * its series, and what in it cannot be read. What draws it (`chart-spec.ts`) adds the axes.
 */
export function chartSeries(
  read: ChartRead,
  table: ChartTable,
): {
  categories: string[]
  numericX: boolean
  xName: string
  series: ChartSeries[]
  problems: ChartProblem[]
} {
  const problems: ChartProblem[] = []
  let notNumber: ChartProblem | undefined
  const number = (cell: string | undefined, row: number, column: number) => {
    const value = cellNumber(cell)
    if (value !== undefined) return value
    notNumber ??= {
      code: 'chart-not-number',
      detail: `row ${row + 2}, column ${column + 1}: ${(cell ?? '').trim()}`,
      row: row + 2,
    }
    return null
  }
  const firsts = table.rows.map((row) => row[0] ?? '')
  const numericX =
    read.type === 'scatter' ||
    (read.type === 'line' && firsts.every((cell) => typeof cellNumber(cell) === 'number'))
  let columns = table.headers.slice(1).map((_, index) => index + 1)
  if (read.type === 'pie' && columns.length > 1) {
    problems.push({ code: 'bad-value', detail: 'chart pie: columns after the second are not used' })
    columns = columns.slice(0, 1)
  }
  const series: ChartSeries[] = columns.map((column) => ({
    name: table.headers[column] ?? '',
    points: table.rows.map((row, index): [number, number | null] => {
      const x = numericX ? number(row[0], index, 0) : index
      return [x ?? Number.NaN, number(row[column], index, column)]
    }),
  }))
  // A point with no x is no point.
  if (numericX)
    for (const one of series) one.points = one.points.filter(([x]) => Number.isFinite(x))
  if (notNumber) problems.push(notNumber)
  // A slice is as large as its value: one below 0 has no size and is not drawn.
  if (read.type === 'pie' && series[0]?.points.some(([, y]) => y !== null && y < 0))
    problems.push({ code: 'bad-value', detail: 'chart pie: negative values are not drawn' })
  return { categories: firsts, numericX, xName: table.headers[0] ?? '', series, problems }
}

/** What reading a chart's data says (CHT-002), without drawing it. */
export function chartDataProblems(read: ChartRead, table: ChartTable | undefined): ChartProblem[] {
  if (read.source === 'conflict' || read.source === 'f') return []
  if (!table || table.rows.length === 0)
    return read.source !== 'src' || table ? [{ code: 'chart-no-data', detail: '' }] : []
  return chartSeries(read, table).problems
}

/** Every chart element under `root` (CHT-001). */
export function chartElements(root: Node): Node[] {
  const found: Node[] = []
  const visit = (n: Node) => {
    if (isElement(n) && text(n, 'name') === 'chart') found.push(n)
    for (const child of nodes(n)) visit(child)
  }
  visit(root)
  return found
}

/**
 * What is said of a page's charts once it is built (CHT-001, CHT-002): values that cannot be
 * read, data written in more than one way or not at all, and a body's CSV cells that are not
 * numbers or rows of other lengths. The data of a `src` file is said when the file is read.
 */
export function checkCharts(root: Node, src: string, findings: Finding[]) {
  for (const n of chartElements(root)) {
    if (!n.src || n.line === undefined) continue
    const line = n.line
    const from = n.src.from
    const range = { from: n.src.head.from, to: n.src.head.to }
    const body = chartBody(src, n)
    // The line a CSV row is written on (1 is the header row), counted in the text.
    const lineOf = (row: number) => {
      const record = body?.records[row - 1]
      if (!record) return line
      return line + (src.slice(from, record.from).match(/\r\n|\r|\n/g)?.length ?? 0)
    }
    const say = (problem: ChartProblem) =>
      findings.push({
        level: 'warning',
        code: problem.code,
        line: problem.row === undefined ? line : lineOf(problem.row),
        range,
        ...(problem.detail ? { detail: problem.detail } : {}),
      })
    const { chart, problems } = readChart(n)
    for (const problem of problems) say(problem)
    if (chart.source === 'body') {
      const csv = readChartCsv(chart.body)
      for (const problem of csv.problems) say(problem)
      if (csv.table) for (const problem of chartDataProblems(chart, csv.table)) say(problem)
      // CSV that cannot be read is said as that alone.
      else if (!csv.problems.length) say({ code: 'chart-no-data', detail: '' })
    } else if (chart.source === 'none') say({ code: 'chart-no-data', detail: '' })
  }
}

const compiledFormulas = new WeakMap<Node, ChartFormulas>()

/** The formulas of a chart the deck has resolved with its functions (LANG-031), if they compile. */
export const chartFormulasOf = (node: Node): ChartFormulas | undefined => compiledFormulas.get(node)

/** Keeps a resolved chart's formulas for whatever draws it. */
export const keepChartFormulas = (node: Node, formulas: ChartFormulas) =>
  compiledFormulas.set(node, formulas)

/** A record of a chart's CSV body as written: where its lines are, and its cells. */
interface ChartBodyRecord {
  /** From the start of its first line to the end of its last, without the line break. */
  from: number
  to: number
  cells: string[]
}

/** A chart's body as written (CHT-002, CHT-006): how deep it is, and its records in order. */
export interface ChartBody {
  /** The chart's own indent; its body is two spaces deeper. */
  lead: string
  /** Where the `:` that opens the body is. */
  colon: number
  /** The start of the line its `]` stands on, for an open chart. */
  close: number
  /** Data written on the opening line, or the chart written on one line: no line is its own. */
  inline: boolean
  records: ChartBodyRecord[]
}

const startOfLine = (src: string, at: number) =>
  Math.max(src.lastIndexOf('\n', at - 1), src.lastIndexOf('\r', at - 1)) + 1

/**
 * The records of a chart's CSV body as written in `src`, the text its offsets are in (CHT-002):
 * blank lines are no records, and a record whose quoted cell holds a line break spans its lines.
 */
export function chartBody(src: string, node: Node): ChartBody | undefined {
  const at = node.src
  if (!at) return undefined
  const lineFrom = startOfLine(src, at.from)
  const lead = /^[ \t]*/.exec(src.slice(lineFrom, at.from))?.[0] ?? ''
  const colon = src.indexOf(':', at.head.to)
  if (colon < 0 || colon >= at.to) return undefined
  if (at.form !== 'open') return { lead, colon, close: at.to, inline: true, records: [] }
  const close = startOfLine(src, at.to - 1)
  const headEnd = src.slice(colon + 1).search(/\r\n|\r|\n/)
  const opened = headEnd < 0 ? at.to : colon + 1 + headEnd
  const inline = src.slice(colon + 1, opened).trim() !== ''
  const records: ChartBodyRecord[] = []
  const depth = lead.length + 2
  let current: { from: number; text: string } | undefined
  let quoted = false
  const line = /[^\r\n]*(?:\r\n|\r|\n)?/g
  // Data written on the opening line is the first record, from after the `:`.
  line.lastIndex = inline
    ? colon + 1
    : opened + (/^(?:\r\n|\r|\n)?/.exec(src.slice(opened))?.[0].length ?? 0)
  for (let match = line.exec(src); match && match.index < close; match = line.exec(src)) {
    if (match[0] === '') break
    const text = match[0].replace(/(?:\r\n|\r|\n)$/, '')
    const end = match.index + text.length
    const content = text.replace(new RegExp(`^ {0,${depth}}`), '')
    for (const c of content) if (c === '"') quoted = !quoted
    current = current
      ? { from: current.from, text: `${current.text}\n${content}` }
      : { from: match.index, text: content }
    if (quoted) continue
    // A line of no cells or of one empty cell (`""`) is no row, as reading the CSV has it.
    const cells = readCsv(current.text).rows?.[0] ?? []
    if (cells.length > 1 || (cells[0] ?? '').trim() !== '')
      records.push({ from: current.from, to: end, cells })
    current = undefined
  }
  return { lead, colon, close, inline, records }
}
