/**
 * PDF handout and speaker-notes print layouts (EXP-001).
 *
 * - `'slides'` (default): 1 slide per page at the deck's own size, no speaker notes.
 * - `'notes'`: A4 portrait, 1 slide in the upper half + rendered speaker notes below.
 * - `'handout-2'`: A4 portrait, 2 slides per page stacked vertically with page numbers.
 * - `'handout-4'`: A4 portrait, 4 slides per page in a 2×2 grid with page numbers.
 *
 * With `includeSteps`, a slide with N builds prints N + 1 times in any layout, for stages 0 to N.
 */
export type PdfLayout = 'slides' | 'notes' | 'handout-2' | 'handout-4'

export interface PdfExportOptions {
  layout?: PdfLayout | undefined
  includeSkipped?: boolean | undefined
  /** One page per build stage of each slide with `step=` builds (default false). */
  includeSteps?: boolean | undefined
}

export function parsePdfLayout(raw: string | undefined): PdfLayout | undefined {
  if (raw === undefined) return undefined
  const v = raw.trim().toLowerCase()
  if (v === 'slides') return 'slides'
  if (v === 'notes') return 'notes'
  if (v === '2' || v === 'handout-2') return 'handout-2'
  if (v === '4' || v === 'handout-4') return 'handout-4'
  return undefined
}
