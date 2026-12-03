/**
 * Which gaps in a text slot fitting may take down before its text size (LYT-017, LANG-017). Only a
 * slide's: a document's or a poster's spacing is the theme's, whatever room its box has (PAGE-004).
 */

/**
 * What sets list items apart in a slot: items after the first, the items of a nested list, or a
 * definition list's later terms and descriptions (LANG-030).
 */
const LIST_GAPS =
  'li + li, li li, dl > dt:not(:first-child), dl > dd + dd, .cm-line.md-li[data-follows]'

/**
 * The pair of item gaps a slot's items are set apart by (LYT-017), as written, or the values
 * unset ones take, as slide.css reads them.
 */
function itemGaps(style: CSSStyleDeclaration) {
  const read = (name: string) => style.getPropertyValue(name).trim()
  return {
    wide: read('--koma-item-gap') || '0.8em',
    tight: read('--koma-item-gap-min') || '0.35em',
  }
}

const PARAGRAPH_BLOCKS = new Set(['P', 'UL', 'OL', 'DL'])
const FIXED_GAP_PARENTS = 'li, figcaption, .koma-table-notes, .footnote'

/** Whether the slot is on a slide: a page of no kind or of kind `slide` (PAGE-003). */
function onSlide(slot: HTMLElement) {
  const kind = slot.closest('.slide')?.getAttribute('data-document-type')
  return kind !== 'article' && kind !== 'poster'
}

function hasSlideParagraphGaps(slot: HTMLElement, style: CSSStyleDeclaration) {
  if (style.getPropertyValue('--koma-paragraph-gap').trim()) return false
  if (slot.querySelector('.cm-line.cm-gap-paragraph')) return true
  for (const block of slot.querySelectorAll('p, ul, ol, dl')) {
    const parent = block.parentElement
    if (!parent || parent.matches(FIXED_GAP_PARENTS)) continue
    const next = block.nextElementSibling
    if (next && PARAGRAPH_BLOCKS.has(next.tagName)) return true
  }
  return false
}

/** Whether a list on a slide follows a local heading at its items' gap (LANG-017). */
function hasHeadingListGaps(slot: HTMLElement) {
  if (slot.querySelector('.cm-line.cm-heading-list')) return true
  for (const list of slot.querySelectorAll('.heading + :is(ul, ol, dl)'))
    if (!list.parentElement?.matches(FIXED_GAP_PARENTS)) return true
  return false
}

/** Display blocks, set apart from their neighbours by the block gap. */
const DISPLAY_BLOCKS = '.math-display, pre, table, blockquote, .diagram, .figure, .grid'
const FIXED_BLOCK_PARENTS = `${FIXED_GAP_PARENTS}, .grid, .figure, .koma-figure`

/** Whether a display block on a slide has a neighbour it is set apart from (LANG-017). */
function hasBlockGaps(slot: HTMLElement, style: CSSStyleDeclaration) {
  const wide = style.getPropertyValue('--koma-block-gap').trim()
  if (wide && wide === style.getPropertyValue('--koma-block-gap-min').trim()) return false
  if (slot.querySelector('.cm-line.cm-gap')) return true
  for (const block of slot.querySelectorAll(DISPLAY_BLOCKS)) {
    if (block.parentElement?.matches(FIXED_BLOCK_PARENTS) !== false) continue
    if (block.previousElementSibling || block.nextElementSibling) return true
  }
  return false
}

/**
 * Whether the slot is on a slide and has list items, paragraphs, lists under headings or display
 * blocks whose gap can be taken down: its wide and tight gaps differ. A theme or deck that sets the
 * two the same keeps its gap (LYT-017). A document's or a poster's gaps are never taken down.
 */
export function hasTightenableGaps(slot: HTMLElement, style: CSSStyleDeclaration) {
  if (!onSlide(slot)) return false
  const { wide, tight } = itemGaps(style)
  return (
    (wide !== tight &&
      (!!slot.querySelector(LIST_GAPS) ||
        hasSlideParagraphGaps(slot, style) ||
        hasHeadingListGaps(slot))) ||
    hasBlockGaps(slot, style)
  )
}
