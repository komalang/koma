import { chartDataProblems, readChart } from '../../lang/semantics/charts/chart'
import type { CsvTableResult } from '../../lang/semantics/charts/csv'
import { readTableWidths } from '../../lang/semantics/tables/table-widths'
import type { Slide } from '../deck-types'
import { tableReferences } from './table-resources'

export interface TableProblem {
  page: number
  line: number | undefined
  level: 'error' | 'warning'
  code: 'invalid-path' | 'unavailable' | 'invalid-csv' | 'uneven' | 'bad-value' | 'chart-not-number'
  path?: string
  message: string
}

/** An absent or malformed resource must not be exported as an apparently complete slide. */
export function tableProblems(
  slides: readonly Slide[],
  tables: ReadonlyMap<string, CsvTableResult> | undefined,
): TableProblem[] {
  return slides.flatMap((slide, index) =>
    tableReferences(slide.content.root).flatMap((ref): TableProblem[] => {
      const common = { page: index + 1, line: ref.line }
      if (ref.error)
        return [{ ...common, level: 'error', code: 'invalid-path', message: ref.error }]
      if (!ref.path) return []
      const data = tables?.get(ref.path)
      if (!data)
        return [
          {
            ...common,
            level: 'error',
            code: 'unavailable',
            path: ref.path,
            message: `${ref.path}: CSV is unavailable`,
          },
        ]
      if (data.error !== undefined)
        return [
          {
            ...common,
            level: 'error',
            code: 'invalid-csv',
            path: ref.path,
            message: `${ref.path}: ${data.error}`,
          },
        ]
      const uneven = data.warnings.map((warning) => ({
        ...common,
        level: 'warning' as const,
        code: 'uneven' as const,
        path: ref.path,
        message: `${ref.path}: ${warning}`,
      }))
      // A chart reads the file's value cells as numbers, as it reads its body's (CHT-002).
      if (ref.chart) {
        const { chart } = readChart(ref.chart)
        const problems = chartDataProblems(chart, { headers: data.headers, rows: data.rows })
        const cell = problems.find((problem) => problem.code === 'chart-not-number')
        return [
          ...uneven,
          ...(cell
            ? [
                {
                  ...common,
                  level: 'warning' as const,
                  code: 'chart-not-number' as const,
                  path: ref.path,
                  message: `${ref.path}: ${cell.detail}`,
                },
              ]
            : []),
        ]
      }
      // Widths that do not name each column once are left out, and the columns measured (TBL-007).
      const widths = readTableWidths(ref.widths)
      const columns = data.headers.length
      return widths && widths.length !== columns
        ? [
            ...uneven,
            {
              ...common,
              level: 'warning' as const,
              code: 'bad-value' as const,
              path: ref.path,
              message: `${ref.path}: widths gives ${widths.length} columns; the table has ${columns}`,
            },
          ]
        : uneven
    }),
  )
}
