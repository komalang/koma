import type PptxGenJS from 'pptxgenjs'
import type { Cell, Table } from '../paragraphs'
import { pxToInches, pxToPoints } from '../units'
import { CODE_FACE } from './pptx-text'

/**
 * A cell's text with each line it breaks as a line break inside the one paragraph, as `<br>`
 * breaks a line in a cell (TBL-007); text with no break goes as it is.
 */
function cellLines(text: string): string | PptxGenJS.TextProps[] {
  const lines = text.split('\n')
  if (lines.length === 1) return text
  return lines.map((line, index) => ({
    text: line,
    options: index ? { softBreakBefore: true } : {},
  }))
}

/**
 * A cell's padding as the library takes a margin: top, right, bottom, left, in inches. The
 * library reads the four as points instead when the first is 1 or more, so a top of an inch or
 * more is given in points.
 */
function cellMargin(padding: Cell['padding']): [number, number, number, number] {
  const sides = [padding.top, padding.right, padding.bottom, padding.left]
  return (pxToInches(padding.top) >= 1 ? sides.map(pxToPoints) : sides.map(pxToInches)) as [
    number,
    number,
    number,
    number,
  ]
}

type CellRun = NonNullable<Cell['runs']>[number]

/**
 * A cell's runs cut where its text breaks a line, each part after a break marked to start a new
 * line inside the one paragraph, as `<br>` breaks a line in a cell (TBL-007).
 */
function brokenRuns(runs: readonly CellRun[]): { run: CellRun; broken: boolean }[] {
  return runs
    .flatMap((run) =>
      run.text.split('\n').map((text, index) => ({ run: { ...run, text }, broken: index > 0 })),
    )
    .filter(({ run, broken }) => broken || run.text !== '')
}

/** A table where it is drawn in its frame, as PowerPoint's own table, with its cells' looks (EXP-002). */
export function addTable(slide: PptxGenJS.Slide, table: Table, frame: { x: number; y: number }) {
  const none = { type: 'none' as const }
  const rule = (drawn?: { width: number; color: string }) =>
    drawn
      ? {
          type: 'solid' as const,
          pt: pxToPoints(drawn.width),
          color: drawn.color,
        }
      : none
  slide.addTable(
    table.rows.map((row) =>
      row.map((cell) => ({
        text: cell.runs
          ? brokenRuns(cell.runs).map(({ run, broken }) => ({
              text: run.text,
              options: {
                ...(broken ? { softBreakBefore: true } : {}),
                ...(run.bold ? { bold: true } : {}),
                ...(run.italic ? { italic: true } : {}),
                ...(run.code ? { fontFace: CODE_FACE } : run.face ? { fontFace: run.face } : {}),
                ...(run.fontSize !== undefined ? { fontSize: pxToPoints(run.fontSize) } : {}),
                ...(run.underline
                  ? { underline: { style: 'sng' as const } }
                  : // A link is underlined in PowerPoint unless told not to: drawn as it is.
                    run.link
                    ? { underline: { style: 'none' as const } }
                    : {}),
                ...(run.strike ? { strike: 'sngStrike' as const } : {}),
                ...(run.color ? { color: run.color } : {}),
                ...(run.lang ? { lang: run.lang } : {}),
                ...(run.superscript ? { superscript: true } : {}),
                ...(run.subscript ? { subscript: true } : {}),
                ...(run.highlight ? { highlight: run.highlight } : {}),
                ...(run.link ? { hyperlink: { ...run.link } } : {}),
              },
            }))
          : cellLines(cell.text),
        options: {
          bold: cell.bold,
          align: cell.align,
          ...(cell.valign ? { valign: cell.valign } : {}),
          fontSize: pxToPoints(cell.fontSize),
          // In the face it is drawn in, not the file's default (Calibri).
          ...(cell.face ? { fontFace: cell.face } : {}),
          margin: cellMargin(cell.padding),
          ...(cell.color ? { color: cell.color } : {}),
          ...(cell.fill ? { fill: { color: cell.fill } } : {}),
          ...(cell.lang ? { lang: cell.lang } : {}),
          // The rules round it, as the slide draws them: top, right, bottom, left.
          border: [rule(cell.top), rule(cell.right), rule(cell.bottom), rule(cell.left)],
        },
      })),
    ),
    {
      x: pxToInches(frame.x + table.x),
      y: pxToInches(frame.y + table.y),
      w: pxToInches(table.w),
      colW: table.columns.map((width) => pxToInches(width)),
      rowH: table.heights.map((height) => pxToInches(height)),
    },
  )
}
