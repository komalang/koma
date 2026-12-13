import { overflows } from './overflow'

/**
 * A slide's footnotes that all fit on one line at no less than this share of their size are
 * set on that line, at the largest share that keeps them there (THM-024).
 */
export const ONE_LINE_REFERENCES_MIN = 0.72

/**
 * Whether the slot is a slide page's references, which prefer one line (THM-024). An article's
 * or a poster's footnotes keep their size.
 */
export function prefersOneLine(slot: HTMLElement) {
  if (!slot.matches('[data-slot="references"]')) return false
  const kind = slot.closest<HTMLElement>('[data-document-type]')?.dataset.documentType
  return (kind ?? 'slide') === 'slide'
}

/**
 * Whether the references stand on one visual line inside their slot: every footnote is one line
 * high, all of them share one row, and nothing runs out of the slot either way. Heights are
 * compared in layout pixels (`clientHeight`), rows by their drawn boxes, so a scaled page and a
 * glyph-trimmed last line (`text-box-trim`) count the same in every engine.
 */
export function onOneLine(slot: HTMLElement) {
  const notes = [...slot.children].filter(
    (child): child is HTMLElement =>
      child instanceof HTMLElement && child.matches('.footnote') && !!child.textContent?.trim(),
  )
  if (!notes.length) return false
  let lowestTop = Number.NEGATIVE_INFINITY
  let highestBottom = Number.POSITIVE_INFINITY
  for (const note of notes) {
    const lineHeight = Number.parseFloat(getComputedStyle(note).lineHeight)
    if (!Number.isFinite(lineHeight) || lineHeight <= 0) return false
    const height = note.clientHeight
    // A second line adds a whole line height; trimming takes away less than half of one.
    if (height <= 0 || height >= lineHeight * 1.5) return false
    const drawn = note.getBoundingClientRect()
    lowestTop = Math.max(lowestTop, drawn.top)
    highestBottom = Math.min(highestBottom, drawn.bottom)
  }
  // Footnotes on one flex row overlap vertically; a wrapped row starts below the first one ends.
  if (lowestTop >= highestBottom) return false
  if (slot.scrollWidth > slot.clientWidth + 1) return false
  return !overflows(slot)
}
