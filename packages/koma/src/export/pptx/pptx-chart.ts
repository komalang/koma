/**
 * Charts as PowerPoint's own charts (CHT-004): each at the place and size it is drawn, with the
 * kind, written axis ends, axis titles, legend place, series names and colours of the chart on
 * the page. The library writes the chart part (`ppt/charts/chartN.xml`) and the small workbook
 * of the same values PowerPoint's "Edit Data" opens (`ppt/embeddings/…xlsx`). A chart of
 * formulas is a smooth scatter chart of 201 points a formula, without marks.
 */
import type PptxGenJS from 'pptxgenjs'
import { type ChartSpec, sampleFormula } from '../../core/lang/semantics/charts/chart-spec'
import { readDefinitions } from '../../core/lang/semantics/charts/formula'
import { curveFormula } from '../../core/lang/semantics/charts/koma-curve'
import type { ChartPicture } from '../measure/measure-types'
import { texText } from '../tex-text'
import { pxToInches, pxToPoints } from '../units'

/** The points a formula is written with in PowerPoint (CHT-004). */
export const PPTX_FORMULA_POINTS = 201

/** An axis title as PowerPoint's text: its `$…$` math as the text it reads as (EXP-005). */
const titleText = (title: string) => title.replace(/\$([^$]+)\$/g, (_, tex: string) => texText(tex))

const LEGEND_PLACES = { top: 't', right: 'r', bottom: 'b' } as const

/** The chart's formulas through PowerPoint's points, or its series as drawn. */
function seriesOf(picture: ChartPicture): ChartSpec['series'] {
  const { spec, programs } = picture
  if (!spec.smooth || !programs || !spec.x) return spec.series
  const domain: [number, number] = spec.written.domain ?? [spec.x.min, spec.x.max]
  return spec.series.map((one, index) => {
    const program = programs[index]
    const compiled = program && curveFormula(program.f, readDefinitions(program.d).definitions)
    return compiled && 'fn' in compiled
      ? { ...one, points: sampleFormula(compiled.fn, domain, PPTX_FORMULA_POINTS) }
      : one
  })
}

/** A value PowerPoint writes: a missing one as an empty cell. */
const cellOf = (v: number | null) => (v === null || !Number.isFinite(v) ? '' : v)

/** What the library takes for the chart: its kind, its data and its options. */
function chartArguments(picture: ChartPicture): {
  type: 'bar' | 'line' | 'pie' | 'scatter'
  data: unknown[]
  options: PptxGenJS.IChartOpts
} {
  const { spec } = picture
  const series = seriesOf(picture)
  const scatter = spec.type === 'scatter' || (spec.type === 'line' && spec.x !== undefined)
  const type =
    spec.type === 'bar' ? 'bar' : spec.type === 'pie' ? 'pie' : scatter ? 'scatter' : 'line'
  const colours = picture.colours.map((c) => c.replace(/^#/, ''))
  const text = picture.textColour.replace(/^#/, '')
  const size = pxToPoints(picture.fontSize)
  let data: unknown[]
  if (type === 'scatter') {
    const xs = (series[0]?.points ?? []).map(([x]) => x)
    data = [
      { name: spec.xName || 'X', values: xs },
      ...series.map((one) => ({ name: one.name, values: one.points.map(([, y]) => cellOf(y)) })),
    ]
  } else {
    const labels = spec.categories ?? []
    data = series.map((one) => ({
      name: one.name,
      labels,
      // A pie's negative value has no slice, on the page or in PowerPoint (CHT-001).
      values: one.points.map(([, y]) => cellOf(type === 'pie' && y !== null && y < 0 ? null : y)),
    }))
  }
  const legend = spec.legend === 'none' ? undefined : LEGEND_PLACES[spec.legend]
  const axisText = {
    catAxisLabelColor: text,
    valAxisLabelColor: text,
    catAxisLabelFontSize: size,
    valAxisLabelFontSize: size,
    catAxisLineShow: true,
    valAxisLineShow: true,
    catAxisLineColor: text,
    valAxisLineColor: text,
    valGridLine: { style: 'none' as const },
    catGridLine: { style: 'none' as const },
    ...(picture.font
      ? { catAxisLabelFontFace: picture.font, valAxisLabelFontFace: picture.font }
      : {}),
  }
  const titles = {
    ...(spec.xTitle
      ? {
          showCatAxisTitle: true,
          catAxisTitle: titleText(spec.xTitle),
          catAxisTitleColor: text,
          catAxisTitleFontSize: size,
        }
      : {}),
    ...(spec.yTitle
      ? {
          showValAxisTitle: true,
          valAxisTitle: titleText(spec.yTitle),
          valAxisTitleColor: text,
          valAxisTitleFontSize: size,
        }
      : {}),
  }
  // Only the ends the file writes are PowerPoint's own; the others it works out itself.
  const range = spec.written.range
  const domain = spec.written.domain
  const ends = {
    ...(range ? { valAxisMinVal: Math.min(...range), valAxisMaxVal: Math.max(...range) } : {}),
    ...(domain && type === 'scatter'
      ? { catAxisMinVal: Math.min(...domain), catAxisMaxVal: Math.max(...domain) }
      : {}),
  }
  const options: PptxGenJS.IChartOpts = {
    x: pxToInches(picture.x),
    y: pxToInches(picture.y),
    w: pxToInches(picture.w),
    h: pxToInches(picture.h),
    chartColors: colours,
    showLegend: legend !== undefined,
    ...(legend ? { legendPos: legend } : {}),
    legendColor: text,
    legendFontSize: size,
    ...(picture.font ? { legendFontFace: picture.font } : {}),
    ...(type === 'pie'
      ? { showPercent: false, showValue: false, dataBorder: { pt: 1, color: 'FFFFFF' } }
      : { ...axisText, ...titles, ...ends }),
    ...(type === 'bar' ? { barDir: 'col', barGrouping: 'clustered' } : {}),
    ...(type === 'scatter' && spec.type === 'scatter'
      ? { lineSize: 0, lineDataSymbolSize: 7 }
      : {}),
    ...(type === 'scatter' && spec.type === 'line' ? { lineSize: 2 } : {}),
    ...(spec.smooth ? { lineSmooth: true, lineDataSymbol: 'none', lineSize: 2 } : {}),
    ...(type === 'line' ? { lineSize: 2 } : {}),
  }
  return { type, data, options }
}

/**
 * Whether a chart has anything PowerPoint can draw: a series with a value, or a pie with a slice.
 * One with nothing (data written two ways, a header row alone, a file not read, a formula that
 * cannot be read) is left out of the slide, as the library cannot write a chart of no series.
 */
export function drawable(picture: ChartPicture): boolean {
  const { spec } = picture
  if (spec.empty) return false
  const values = spec.series.flatMap((one) => one.points.map(([, y]) => y))
  if (spec.type === 'pie')
    return (spec.series[0]?.points ?? []).some(([, y]) => y !== null && y > 0)
  return values.some((y) => y !== null && Number.isFinite(y))
}

/** Puts the chart on the slide as PowerPoint's own (CHT-004), when it has anything to draw. */
export function addChart(pptx: PptxGenJS, slide: PptxGenJS.Slide, picture: ChartPicture) {
  if (!drawable(picture)) return
  const { type, data, options } = chartArguments(picture)
  const kinds = {
    bar: pptx.ChartType.bar,
    line: pptx.ChartType.line,
    pie: pptx.ChartType.pie,
    scatter: pptx.ChartType.scatter,
  }
  slide.addChart(
    kinds[type] as unknown as PptxGenJS.CHART_NAME,
    data as PptxGenJS.OptsChartData[],
    options,
  )
}

/**
 * A chart part as PowerPoint reads it without repair (CHT-004): a missing value has no point
 * rather than an empty one, ticks point inward on each value axis and a category axis has none
 * as on the page (CHT-003; the library's types cannot name `in`), and a chart whose series are
 * smooth is a smooth scatter (the library writes every scatter chart with marks between straight
 * lines).
 */
export function chartPartAsDrawn(xml: string): string {
  const points = xml
    .replace(/<c:pt idx="\d+"><c:v><\/c:v><\/c:pt>/g, '')
    .replace(/<c:(valAx|catAx)>[\s\S]*?<\/c:\1>/g, (axis, kind: string) =>
      axis.replace(
        /<c:majorTickMark val="[a-z]+"\/>/,
        `<c:majorTickMark val="${kind === 'valAx' ? 'in' : 'none'}"/>`,
      ),
    )
  if (!points.includes('<c:scatterChart>') || !points.includes('<c:smooth val="1"/>')) return points
  return points.replace(
    '<c:scatterStyle val="lineMarker"/>',
    '<c:scatterStyle val="smoothMarker"/>',
  )
}
