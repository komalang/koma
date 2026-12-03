import type { ChartFormulas, ChartRead, ChartTable } from '../../core/lang/semantics/charts/chart'

/** Axis titles drawn as the page's text, by axis. */
export type ChartTitles = { x?: string; y?: string }

/** What reading a chart gives its drawing (`chart.ts`): its data, titles and formulas. */
export interface ChartInput {
  read: ChartRead
  table?: ChartTable
  titles?: ChartTitles
  programs?: ChartFormulas['programs']
}
