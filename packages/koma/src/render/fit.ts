import { drawRoleColours } from './styles/role-colours'
/**
 * Text that does not fit its slot is made to fit within it (LYT-017): the slot keeps its place
 * and size. First the space between its list items goes down, continuously, from the theme's
 * wide gap towards its tight one; only if the text still runs out at the tight gap are the
 * sizes its text is set in made smaller together, as PowerPoint's shrink on overflow does, to
 * half at the least. The label keeps its size.
 */

import { drawCharts } from './chart/chart'
import { sizeCrops } from './crop'
import { placeConnectors, placeLineLabels, sizeLineHeads } from './diagram/connectors'
import { drawCurves } from './diagram/curve'
import { markAlignedFrames } from './fit/aligned-frames'
import { markColumnOverflow, markFlowColumns } from './fit/flow-columns'
import { lengthenLastLines, markShortLines } from './fit/line-breaks'
import { type Roots, rootsOf, within } from './fit/roots'
import { fitSlot, restore } from './fit/slot-text'
import { clearTableFill, fillTables } from './fit/table-fill'
import { placeShapeText } from './shape-text'
import { fitTablesIn } from './table-columns'
import { drawPhraseBreaks } from './text/auto-phrase-fallback'
import { centreGlyphs } from './text/glyph-centre'

export { alignOf, markAlignedFrames } from './fit/aligned-frames'
export {
  columnFindings,
  flowItems,
  fragmentsOf,
  keepFlowColumns,
  splitAcrossColumns,
} from './fit/flow-columns'
export { lengthenLastLines, markShortLines } from './fit/line-breaks'
export { overflows } from './fit/overflow'
export type { Roots } from './fit/roots'
export { atFullTextSize, FIT_BLOCK_PADDING, FIT_SIZE_TOKENS } from './fit/slot-text'
export { keepFilledRows } from './fit/table-fill'

/**
 * What fitting takes as a frame: each slot, each koma placed on a page, and each row or column of
 * a split, whose height or width its weight sets (LANG-023). A koma written inside a frame with a
 * size of its own is not fitted: text that runs out of it is said, not made smaller.
 */
// A line has no text frame (INS-013, INS-015).
const FRAMES = '.slide .slot, .slide .box.koma:not(.line), .slide .koma-split > .koma[data-from]'

/**
 * Whether a row or column has more text than its own height holds. One that only sits lower,
 * because the text before it runs out, is its frame's to fit.
 */
function holdsTooMuch(frame: HTMLElement) {
  return frame.matches('.slot, .box') || frame.scrollHeight > frame.clientHeight + 1
}

/**
 * Fits the text of every frame under `root` (LYT-017), each frame after the ones inside it: a
 * row whose text runs out of the height its weight gives it closes up and, only if it must, is
 * made smaller on its own, so its body is not made smaller for it. All are put back to their
 * authored size first, so a frame is never measured against an inner one's last fitting.
 *
 * Given several pages, each step is taken on all of them before the next, so the pages are
 * measured together rather than laid out again one page at a time (SRC-004). Pages do not
 * change each other's layout, so each is fitted as it would be on its own.
 */
export function fitSlots(root: Roots) {
  const roots = rootsOf(root)
  for (const one of roots) drawRoleColours(one)
  // Where the browser cannot break Japanese between phrases, the drawing is given the breaks,
  // before any text is measured; the pages are fitted again once they first can be (THM-001).
  drawPhraseBreaks(roots, fitSlots)
  // Flow columns are laid out from their marks before any text is measured (LYT-019).
  markFlowColumns(roots)
  markShortLines(roots)
  markAlignedFrames(roots)
  for (const one of roots) fitTablesIn(one, null)
  // A cropped picture's frame has its proportions before anything is measured (7m).
  for (const one of roots) sizeCrops(one)
  // A shape's text goes in the rectangle inside its outline, before any text is fitted (LANG-041).
  placeShapeText(roots)
  // A table that fills its written height is measured with its rows at their own height (TBL-010).
  clearTableFill(roots)
  const frames = within(roots, FRAMES)
  for (const frame of frames) restore(frame)
  // Text in flow columns is never made smaller: what does not fit them is said (LYT-021).
  for (const frame of frames.reverse())
    if (!inFlowColumns(frame) && holdsTooMuch(frame)) fitSlot(frame)
  // Once its text is fitted, a table with a written height shares what is left among its rows.
  fillTables(roots)
  for (const one of roots) lengthenLastLines(one)
  // A fixed-height label centres its glyphs, once its lines are broken where they stay (RND-016).
  centreGlyphs(roots)
  // Lines meet their boxes where the boxes are drawn, once their text is fitted (INS-010).
  for (const one of roots) placeConnectors(one)
  // A line's heads follow the width its page draws it with (INS-011).
  for (const one of roots) sizeLineHeads(one)
  // Line labels sit beside their lines where nothing overlaps them (INS-017, INS-018).
  for (const one of roots) placeLineLabels(one)
  // A curve is drawn through a point about every pixel of the size it is drawn (LANG-031).
  for (const one of roots) drawCurves(one)
  // A chart is drawn for the size it is drawn at and the size of its text (CHT-003).
  for (const one of roots) drawCharts(one)
  // What does not fit its flow columns, once everything in them is drawn (LYT-021).
  markColumnOverflow(roots)
}

/**
 * What fitting draws last, from where the fitted boxes ended up: lines meeting their boxes, with
 * their heads and labels, curves and charts (INS-010, INS-011, INS-017, LANG-031, CHT-003).
 */
const DRAWN_AFTER_FIT = '.slide .koma:is(.line, .curve), .slide .koma-chart'

/**
 * Gives `content` the lines, curves and charts its drawn copy `host` settled with `fitSlots`, so
 * a file that runs no script, as a page drawn into a PNG, holds them where the app draws them
 * (EXP-003, EXP-004). The two are the same pages, so each takes the copy at its place.
 */
export function keepDrawnDiagrams(host: ParentNode, content: ParentNode) {
  const drawn = [...host.querySelectorAll(DRAWN_AFTER_FIT)]
  for (const [index, element] of [...content.querySelectorAll(DRAWN_AFTER_FIT)].entries()) {
    const copy = drawn[index]
    if (copy) element.replaceWith(copy.cloneNode(true))
  }
}

/** Whether a frame holds flow columns or is held in them, so its text keeps its size (LYT-021). */
const inFlowColumns = (frame: HTMLElement) =>
  frame.matches('[data-flow-columns], [data-flow-columns] *') ||
  frame.querySelector('[data-flow-columns]') !== null
