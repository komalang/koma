// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { type Cell, collapseRules, tablesOf } from './paragraphs'

// 2026-11-17, 本人決定: tables take four combinable styles, alike in PowerPoint (TBL-008).

describe('TBL-008: PowerPoint cells take the styles’ rules and grounds', () => {
  it('TBL-008: a grid’s side rules and a row’s ground reach the cells', () => {
    const box = document.createElement('div')
    box.innerHTML =
      '<table style="border-top: 6px solid rgb(45, 40, 127)"><thead><tr>' +
      '<th style="border-left: 1px solid rgb(217, 219, 229); border-right: 1px solid rgb(217, 219, 229); border-bottom: 2px solid rgb(0, 0, 0); background-color: rgb(234, 234, 242)">A</th>' +
      '<th style="border-left: 1px solid rgb(217, 219, 229)">B</th></tr></thead><tbody>' +
      '<tr style="background-color: rgb(242, 243, 247)"><td style="border-top: 1px solid rgb(217, 219, 229)">1</td><td>2</td></tr>' +
      '</tbody></table>'
    const [table] = tablesOf(box)
    const [[a, b] = [], [one, two] = []] = table?.rows ?? []
    expect(a?.top).toEqual({ width: 6, color: '2D287F' })
    expect(a?.left).toEqual({ width: 1, color: 'D9DBE5' })
    expect(a?.right).toEqual({ width: 1, color: 'D9DBE5' })
    expect(b?.left).toEqual({ width: 1, color: 'D9DBE5' })
    expect(a?.fill).toBe('EAEAF2')
    // The header's rule is wider than the grid's under it, so both cells take the header's.
    expect(a?.bottom).toEqual({ width: 2, color: '000000' })
    expect(one?.top).toEqual({ width: 2, color: '000000' })
    // A stripe given to the row fills its cells.
    expect(one?.fill).toBe('F2F3F7')
    expect(two?.fill).toBe('F2F3F7')
  })

  it('TBL-008: an edge only one cell rules keeps its rule on that cell alone', () => {
    const line = { width: 1, color: 'D9DBE5' }
    const rows: Cell[][] = [
      [
        {
          right: line,
          text: 'a',
          bold: false,
          align: 'left' as const,
          fontSize: 10,
          padding: { top: 0, right: 0, bottom: 0, left: 0 },
        },
        {
          text: 'b',
          bold: false,
          align: 'left' as const,
          fontSize: 10,
          padding: { top: 0, right: 0, bottom: 0, left: 0 },
        },
      ],
    ]
    collapseRules(rows)
    expect(rows[0]?.[0]?.right).toEqual(line)
    expect(rows[0]?.[1]?.left).toBeUndefined()
  })
})
