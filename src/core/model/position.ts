import type { Document } from './deck'

/**
 * The slide a position in the deck belongs to (SRC-006). Each slide owns the
 * text from the separator line before it up to the next one, so a separator
 * and a slide's own frontmatter belong to the slide after them, and the
 * deck's frontmatter to the first slide.
 */
export function slideAt(deck: Document, position: number): number {
  const { slides } = deck
  let low = 0
  let high = slides.length - 1
  // The last slide whose separator, which starts where the slide before it ends, is at or before the position.
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    const separator = slides[middle - 1]?.to ?? 0
    if (separator <= position) low = middle
    else high = middle - 1
  }
  return Math.max(0, low)
}

/**
 * Where a line of the deck's text starts, counting lines from 1 (GIT-002). A line past the end
 * is the last line, and one before the start is the first.
 */
export function lineStartAt(text: string, line: number): number {
  let at = 0
  for (let number = 1; number < line; number++) {
    const end = text.indexOf('\n', at)
    if (end < 0) break
    at = end + 1
  }
  return at
}
