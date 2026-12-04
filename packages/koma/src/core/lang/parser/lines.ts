/**
 * What each line of Koma text is (LANG-002 to LANG-012): a setting, an `===`
 * around the deck's settings, a page
 * line, a koma's opening, closing or one-line form, a hidden comment, a line inside a code fence
 * or `$$` block, or text. The reader builds the tree from this and the tagger colours from it,
 * so the two never disagree about what is structure.
 */

export { balanced, missingColon, OPENER } from './bracket-lines'
export type { Line, Scan } from './line-kinds'
export { SAID_AS_TEXT, scanLines } from './line-scan'
export {
  rebaseStructure,
  structureDepth,
  structureFragment,
  structureStart,
} from './line-structure'
export { escapeNoteBoundaries } from './note-lines'
export { trailingComment, valueRange } from './setting-lines'
