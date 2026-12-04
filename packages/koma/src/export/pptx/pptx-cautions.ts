import type { MissingAlt } from '../missing-alt'
import type { OmittedCharts } from '../omitted-charts'
import type { PlainFormulas } from '../plain-formulas'
import type { FlowColumnItems, UnheldEnds } from '../unheld-ends'

/**
 * What an export says, without refusing it, about what it wrote other than as drawn or described:
 * one sentence each (INS-014, EXP-002, EXP-005, AST-001, CHT-004, LYT-023). The sentences come
 * from `say`, so KomaDocs words them in its interface's language from its own messages, and
 * `koma export --to pptx` prints the English ones (english-cautions.ts), which the app never loads.
 */

/** The messages the cautions are made of (english-cautions.ts has the command line's words). */
export type CautionKey =
  | 'pptxUnheldEnd'
  | 'pptxUnheldEnds'
  | 'pptxPlainFormula'
  | 'pptxPlainFormulas'
  | 'exportMissingAlt'
  | 'exportMissingAlts'
  | 'pptxOmittedChart'
  | 'pptxOmittedCharts'
  | 'pptxFlowColumns'
  | 'pptxUnheldPage'
  | 'pptxUnheldPages'
  | 'pptxUnheldPagesSeparator'

/** Words one caution message with its values, as the interface's messages do. */
export type Say = (key: CautionKey, values?: Readonly<Record<string, string | number>>) => string

/** Where the counted things are: `slide 2` or `slides 1, 3`. */
function where(pages: readonly number[], say: Say): string {
  return say(pages.length === 1 ? 'pptxUnheldPage' : 'pptxUnheldPages', {
    pages: pages.join(say('pptxUnheldPagesSeparator')),
  })
}

/** Line ends met off the middle of a box's side, placed where drawn but not held to the box. */
export function unheldEndsCaution(ends: UnheldEnds, say: Say): string | undefined {
  if (!ends.count) return undefined
  return say(ends.count === 1 ? 'pptxUnheldEnd' : 'pptxUnheldEnds', {
    count: ends.count,
    where: where(ends.pages, say),
  })
}

/** Formulas in text written as plain text that does not look as drawn, as a root without its bar. */
export function plainFormulasCaution(formulas: PlainFormulas, say: Say): string | undefined {
  if (!formulas.count) return undefined
  return say(formulas.count === 1 ? 'pptxPlainFormula' : 'pptxPlainFormulas', {
    count: formulas.count,
    where: where(formulas.pages, say),
  })
}

/** Pictures with no alt text written (PowerPoint or HTML); said only here, never as a lint. */
export function missingAltCaution(alt: MissingAlt, say: Say): string | undefined {
  if (!alt.count) return undefined
  return say(alt.count === 1 ? 'exportMissingAlt' : 'exportMissingAlts', {
    count: alt.count,
    where: where(alt.pages, say),
  })
}

/** Charts with nothing to draw, left out, as PowerPoint has no chart of no series. */
function omittedChartsCaution(charts: OmittedCharts, say: Say): string | undefined {
  if (!charts.count) return undefined
  return say(charts.count === 1 ? 'pptxOmittedChart' : 'pptxOmittedCharts', {
    count: charts.count,
    where: where(charts.pages, say),
  })
}

/** Flow columns written as boxes where they are drawn, whose text no longer flows on. */
function flowColumnsCaution(columns: FlowColumnItems, say: Say): string | undefined {
  if (!columns.count) return undefined
  return say('pptxFlowColumns', { where: where(columns.pages, say) })
}

/** What an export noted about what it wrote, by kind; a PowerPoint has all of them. */
export interface ExportNotes {
  charts?: OmittedCharts
  unheld?: UnheldEnds
  plain?: PlainFormulas
  alt?: MissingAlt
  columns?: FlowColumnItems
}

/** What an export says about what it wrote other than as drawn or described, one sentence each. */
export function pptxCautions(notes: ExportNotes, say: Say): string[] {
  return [
    notes.unheld && unheldEndsCaution(notes.unheld, say),
    notes.plain && plainFormulasCaution(notes.plain, say),
    notes.alt && missingAltCaution(notes.alt, say),
    notes.charts && omittedChartsCaution(notes.charts, say),
    notes.columns && flowColumnsCaution(notes.columns, say),
  ].filter((said): said is string => !!said)
}
