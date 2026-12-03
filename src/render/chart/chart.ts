/**
 * Charts on the page (CHT-001, CHT-003). Reading a chart is here, with the page; drawing it is
 * `chart-draw.ts`, loaded only when a deck has a chart, so a deck without one never loads it.
 * Until it is loaded, a chart is written as what reading it gave, and drawn once it is; each load
 * bumps `chartVersion` so slides drawn before it are drawn again, as diagrams are.
 */

import { parseInline } from '../../core/lang/parser/markdown/markdown-inline'
import {
  type ChartTable,
  chartElements,
  chartFormulasOf,
  readChart,
  readChartCsv,
} from '../../core/lang/semantics/charts/chart'
import type { Node } from '../../core/lang/tree'
import type { Document } from '../../core/model/deck'
import { csvPath } from '../../core/model/resources/table-resources'
import type { RenderContext } from '../context'
import { escapeHtml } from '../html'
import { renderInlines } from '../text/text'
import { keepChartInput } from './chart-inputs'
import type { ChartInput } from './chart-types'

type Draw = typeof import('./chart-draw')
let draw: Draw | undefined
let loading: Promise<void> | undefined
let version = 0

/** Changes once the charts' drawing is loaded. */
export const chartVersion = () => version

/** Whether any page of the deck, or what its theme draws behind one, holds a chart. */
const hasCharts = (deck: Document) =>
  deck.slides.some(
    (slide) =>
      chartElements(slide.content.root).length > 0 ||
      (slide.decorations !== undefined && chartElements(slide.decorations.root).length > 0),
  )

/**
 * Loads the charts' drawing, when `deck` holds a chart or none is given, so slides are drawn with
 * their charts; resolved at once when it is loaded or not needed.
 */
export function loadCharts(deck?: Document): Promise<void> {
  if (draw || (deck && !hasCharts(deck))) return Promise.resolve()
  loading ??= import('./chart-draw').then((module) => {
    draw = module
    version++
  })
  return loading
}

/** A title with `$…$` drawn as a line of the page's text, its math as math (CHT-001). */
const titleHtml = (title: string | undefined, cx: RenderContext) =>
  title?.includes('$') ? renderInlines(parseInline(title), cx) : undefined

/** A chart element's data, from its body, its `src` file or its formulas, and its titles. */
function chartInput(k: Node, cx: RenderContext): ChartInput {
  const { chart } = readChart(k)
  let table: ChartTable | undefined
  if (chart.source === 'body') table = readChartCsv(chart.body).table
  if (chart.source === 'src' && chart.src) {
    const path = csvPath(chart.src)
    const read = path ? cx.tables?.get(path) : undefined
    if (read?.headers) table = { headers: read.headers, rows: read.rows }
  }
  const programs = chart.source === 'f' ? chartFormulasOf(k)?.programs : undefined
  const x = titleHtml(chart.xTitle, cx)
  const y = titleHtml(chart.yTitle, cx)
  return {
    read: chart,
    ...(table ? { table } : {}),
    ...(x || y ? { titles: { ...(x ? { x } : {}), ...(y ? { y } : {}) } } : {}),
    ...(programs ? { programs } : {}),
  }
}

/** A chart element's inside: its drawing at the size it is given, once the drawing is loaded. */
export function renderChart(
  k: Node,
  cx: RenderContext,
  size: { w?: number | undefined; h?: number | undefined } = {},
): string {
  const input = chartInput(k, cx)
  // Kept by a key only the page knows: the drawing reads it there, never from the element.
  const key = keepChartInput(k, input)
  if (draw) return draw.drawnChart(input, key, size)
  void loadCharts()
  return `<div class="koma-chart" data-chart-key="${escapeHtml(key)}"></div>`
}

/** Draws each chart under `root` for the size it is laid out at (CHT-003), once loaded. */
export function drawCharts(root: ParentNode) {
  if (draw) draw.drawCharts(root)
  else if (
    [...root.querySelectorAll('.koma-chart[data-chart-key]')].some(
      (one) => !one.querySelector('svg'),
    )
  )
    void loadCharts().then(() => draw?.drawCharts(root))
}
