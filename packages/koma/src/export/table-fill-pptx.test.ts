// @vitest-environment jsdom
import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { type Table, tablesOf } from './paragraphs'
import { buildPptx } from './pptx/pptx'

// A [table] with a written height fills it, alike in PowerPoint (TBL-010, AGE-1097).

const PAGE = { width: 1920, height: 1080 }
const EMU = 9525

const cell = (text: string, valign?: 'middle') => ({
  text,
  bold: false,
  align: 'left' as const,
  ...(valign ? { valign } : {}),
  fontSize: 24,
  padding: { top: 4, right: 4, bottom: 4, left: 4 },
})

async function slideXml(table: Table) {
  const frame = { x: 100, y: 100, w: 800, h: 400, r: 0, paragraphs: [], pictures: [] }
  const blob = await buildPptx(
    [{ images: [], notes: '', frames: [{ ...frame, tables: [table] }] }],
    PAGE,
  )
  const zip = await JSZip.loadAsync(await blob.arrayBuffer())
  return (await zip.file('ppt/slides/slide1.xml')?.async('string')) ?? ''
}

describe('TBL-010: PowerPoint has the rows a filled table shares', () => {
  it('TBL-010: a centred cell is read as centred; a cell at the top has no alignment', () => {
    const box = document.createElement('div')
    box.innerHTML =
      '<table><thead><tr><th style="vertical-align: middle">A</th></tr></thead>' +
      '<tbody><tr style="height: 90px"><td style="vertical-align: middle">1</td></tr>' +
      '<tr><td style="vertical-align: top">2</td></tr></tbody></table>'
    const [table] = tablesOf(box)
    expect(table?.rows.map((row) => row[0]?.valign)).toEqual(['middle', 'middle', undefined])
  })

  it('TBL-010: the header keeps its height, the body rows take theirs, their text centred', async () => {
    const xml = await slideXml({
      x: 0,
      y: 0,
      w: 800,
      h: 400,
      columns: [800],
      heights: [40, 120, 120, 120],
      rows: [
        [cell('Col', 'middle')],
        [cell('1', 'middle')],
        [cell('2', 'middle')],
        [cell('3', 'middle')],
      ],
    })
    const heights = [...xml.matchAll(/<a:tr h="(\d+)"/g)].map((match) => Number(match[1]) / EMU)
    expect(heights).toEqual([40, 120, 120, 120])
    expect(xml.match(/anchor="ctr"/g)).toHaveLength(4)
  })

  it('TBL-010: a table that does not fill a height keeps its cells at the top', async () => {
    const xml = await slideXml({
      x: 0,
      y: 0,
      w: 800,
      h: 70,
      columns: [800],
      heights: [40, 30],
      rows: [[cell('Col')], [cell('1')]],
    })
    expect(xml).not.toContain('anchor="ctr"')
  })
})
