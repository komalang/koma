import type { MeasuredSlide } from './measure'

/** Formulas in text PowerPoint shows as plain text, not as drawn, and their pages. */
export interface PlainFormulas {
  count: number
  /** Page numbers from 1, in order, each once. */
  pages: number[]
}

/**
 * The formulas in running text and in table cells whose text form does not look as the slide
 * draws them, as a root's bar or a stacked fraction (EXP-005): PowerPoint's text cannot draw them.
 */
export function plainFormulas(slides: readonly Pick<MeasuredSlide, 'frames'>[]): PlainFormulas {
  let count = 0
  const pages: number[] = []
  slides.forEach((slide, index) => {
    const runs = slide.frames.flatMap((frame) => [
      ...frame.paragraphs.flatMap((paragraph) => paragraph.runs),
      ...(frame.tables ?? []).flatMap((table) =>
        table.rows.flat().flatMap((cell) => cell.runs ?? []),
      ),
    ])
    const here = runs.filter((run) => run.plain).length
    if (!here) return
    count += here
    pages.push(index + 1)
  })
  return { count, pages }
}
