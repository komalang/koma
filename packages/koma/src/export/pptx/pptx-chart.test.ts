import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import {
  compileChartFormulas,
  readChart,
  readChartCsv,
} from '../../core/lang/semantics/charts/chart'
import { chartSpec } from '../../core/lang/semantics/charts/chart-spec'
import { buildDeck } from '../../core/model/deck'
import type { ChartPicture, MeasuredSlide } from '../measure/measure-types'
import { omittedCharts } from '../omitted-charts'
import { buildPptx } from './pptx'
import { chartPartAsDrawn, PPTX_FORMULA_POINTS } from './pptx-chart'

const PAGE = { width: 1920, height: 1080 }

/** A chart as the page would measure it, from its source. */
function pictureOf(source: string): ChartPicture {
  const deck = buildDeck(source)
  const node = deck.slides[0]?.content.boxes[0]?.node
  if (!node) throw new Error('no chart')
  const { chart } = readChart(node)
  const formulas = chart.source === 'f' ? compileChartFormulas(chart.formulas, {}) : undefined
  const compiled = formulas && 'fns' in formulas ? formulas : undefined
  const table = chart.source === 'body' ? readChartCsv(chart.body).table : undefined
  const { spec } = chartSpec(chart, { table, formulas: compiled })
  return {
    kind: 'chart',
    spec,
    ...(compiled ? { programs: compiled.programs } : {}),
    colours: ['#0072b2', '#d55e00', '#009e73'],
    textColour: '#16161d',
    fontSize: 20,
    x: 100,
    y: 120,
    w: 960,
    h: 576,
    r: 0,
  }
}

async function exported(source: string) {
  const slide: MeasuredSlide = {
    frames: [
      { x: 100, y: 120, w: 960, h: 576, r: 0, paragraphs: [], pictures: [pictureOf(source)] },
    ],
    images: [],
    notes: '',
  }
  const blob = await buildPptx([slide], PAGE, 'Charts', undefined, undefined, 'other')
  const zip = await JSZip.loadAsync(await blob.arrayBuffer())
  const files = Object.keys(zip.files)
  const chartName = files.find((f) => /^ppt\/charts\/chart\d+\.xml$/.test(f)) ?? ''
  const chart = (await zip.file(chartName)?.async('string')) ?? ''
  const rels =
    (await zip
      .file(chartName.replace('charts/', 'charts/_rels/').concat('.rels'))
      ?.async('string')) ?? ''
  const slideXml = (await zip.file('ppt/slides/slide1.xml')?.async('string')) ?? ''
  const types = (await zip.file('[Content_Types].xml')?.async('string')) ?? ''
  return { zip, files, chart, rels, slideXml, types }
}

const BARS = [
  '[chart type=bar x-title="Room" y-title="Time (s)" legend=top range=(0, 2) x=0px y=0px w=900px:',
  '  Room,500 Hz,2 kHz',
  '  Hall,1.2,0.9',
  '  Studio,1.8,',
  ']',
  '',
].join('\n')

describe('CHT-004: a chart in PowerPoint', () => {
  it('CHT-004: a bar chart is a column c:barChart with its titles, legend, range and colours', async () => {
    const { chart, slideXml, types } = await exported(BARS)
    expect(chart).toContain('<c:barChart>')
    expect(chart).toContain('<c:barDir val="col"/>')
    expect(chart).toContain('<c:legendPos val="t"/>')
    expect(chart).toContain('<c:min val="0"/>')
    expect(chart).toContain('<c:max val="2"/>')
    expect(chart).toContain('Time (s)')
    expect(chart).toContain('Room')
    expect(chart).toContain('500 Hz')
    expect(chart).toContain('0072B2')
    expect(chart).toContain('D55E00')
    // The missing value is no point at all.
    expect(chart).not.toContain('<c:v></c:v>')
    expect(slideXml).toContain('<c:chart ')
    expect(slideXml).toContain('graphicFrame')
    expect(types).toContain('drawingml.chart+xml')
  })

  it('CHT-004: embeds a workbook of the same values for Edit Data', async () => {
    const { zip, files, rels, chart } = await exported(BARS)
    const book = files.find((f) => /^ppt\/embeddings\/.*\.xlsx$/.test(f))
    expect(book).toBeDefined()
    expect(rels).toContain('../embeddings')
    expect(chart).toContain('<c:externalData r:id="rId1">')
    const inner = await JSZip.loadAsync(
      await (zip.file(book as string)?.async('arraybuffer') ?? new ArrayBuffer(0)),
    )
    const sheet = (await inner.file('xl/worksheets/sheet1.xml')?.async('string')) ?? ''
    const strings = (await inner.file('xl/sharedStrings.xml')?.async('string')) ?? ''
    expect(strings).toContain('Studio')
    expect(sheet).toContain('1.8')
  })

  it('CHT-004: a line of items is c:lineChart; a line of numbers and a scatter are c:scatterChart', async () => {
    expect(
      (await exported('[chart x=0px y=0px w=900px:\n  k,v\n  a,1\n  b,2\n]\n')).chart,
    ).toContain('<c:lineChart>')
    expect(
      (await exported('[chart x=0px y=0px w=900px:\n  t,v\n  0,1\n  5,2\n]\n')).chart,
    ).toContain('<c:scatterChart>')
    const scatter = (
      await exported(
        '[chart type=scatter domain=(0, 10) x=0px y=0px w=900px:\n  x,y\n  1,2\n  3,4\n]\n',
      )
    ).chart
    expect(scatter).toContain('<c:scatterChart>')
    expect(scatter).toContain('<c:scatterStyle val="lineMarker"/>')
    expect(scatter).toContain('<c:max val="10"/>')
  })

  it('CHT-004: ticks point inward as on the page; a category axis has none', async () => {
    const bars = (await exported(BARS)).chart
    expect(bars.match(/<c:majorTickMark val="[a-z]+"\/>/g)).toEqual([
      '<c:majorTickMark val="none"/>',
      '<c:majorTickMark val="in"/>',
    ])
    const scatter = (await exported('[chart x=0px y=0px w=900px:\n  t,v\n  0,1\n  5,2\n]\n')).chart
    expect(scatter.match(/<c:majorTickMark val="[a-z]+"\/>/g)).toEqual([
      '<c:majorTickMark val="in"/>',
      '<c:majorTickMark val="in"/>',
    ])
  })

  it('CHT-004: a pie is c:pieChart', async () => {
    const { chart } = await exported(
      '[chart type=pie x=0px y=0px w=900px:\n  k,v\n  a,1\n  b,3\n]\n',
    )
    expect(chart).toContain('<c:pieChart>')
    expect(chart).toContain('<c:legendPos val="b"/>')
  })

  it('CHT-004: formulas are smooth scatter series of 201 points, without marks, a missing value empty', async () => {
    const { chart } = await exported(
      '[chart f="sin(x); 1/(x-0.5)" domain=(0, 1) x=0px y=0px w=900px:]\n',
    )
    expect(chart).toContain('<c:scatterStyle val="smoothMarker"/>')
    expect(chart).toContain('<c:smooth val="1"/>')
    expect(chart).toContain('<c:symbol val="none"/>')
    expect(chart).toContain(`<c:ptCount val="${PPTX_FORMULA_POINTS}"/>`)
    expect(chart).toContain('<c:max val="1"/>')
    expect(chart).not.toContain('<c:v></c:v>')
  })

  it('CHT-004: only a smooth scatter chart is rewritten', () => {
    const plain = '<c:scatterChart><c:scatterStyle val="lineMarker"/><c:smooth val="0"/>'
    expect(chartPartAsDrawn(plain)).toBe(plain)
  })
})

describe('CHT-004: a chart with nothing to draw in PowerPoint', () => {
  it('CHT-004: is left out rather than failing the export', async () => {
    for (const source of [
      '[chart x=0px y=0px w=900px:\n  k,v\n]\n',
      '[chart x=0px y=0px w=900px:]\n',
      '[chart type=pie x=0px y=0px w=900px:\n  k,v\n  a,0\n  b,-1\n]\n',
      '[chart f="x" x=0px y=0px w=900px:\n  a,b\n  1,2\n]\n',
    ]) {
      const { files } = await exported(source)
      expect(
        files.filter((f) => /^ppt\/charts\/chart\d+\.xml$/.test(f)),
        source,
      ).toEqual([])
    }
  })
})

it('CHT-004: an axis title’s math is written as the text it reads as', async () => {
  const { chart } = await exported(
    '[chart x-title="$\\\\alpha$ (s)" y-title="$x^2$" x=0px y=0px w=900px:\n  t,v\n  0,1\n  1,2\n]\n',
  )
  expect(chart).toContain('α (s)')
  expect(chart).toContain('x²')
  expect(chart).not.toContain('\\alpha')
  expect(chart).not.toContain('x^2')
})

it('CHT-004: the export counts the charts it leaves out, by page', () => {
  const empty = pictureOf('[chart x=0px y=0px w=900px:\n  k,v\n  a,\n]\n')
  const drawn = pictureOf('[chart x=0px y=0px w=900px:\n  k,v\n  a,1\n]\n')
  const frame = (pictures: ChartPicture[]) => ({
    x: 0,
    y: 0,
    w: 1,
    h: 1,
    r: 0,
    paragraphs: [],
    pictures,
  })
  expect(
    omittedCharts([{ frames: [frame([drawn])] }, { frames: [frame([empty, empty])] }]),
  ).toEqual({
    count: 2,
    pages: [2],
  })
})
