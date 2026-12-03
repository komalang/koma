import type { MeasuredSlide } from './measure'
import { drawable } from './pptx/pptx-chart'

/** Charts left out of a PowerPoint export as they have nothing to draw, and their pages. */
export interface OmittedCharts {
  count: number
  /** Page numbers from 1, in order, each once. */
  pages: number[]
}

/**
 * The charts with nothing PowerPoint can draw (CHT-004): every value missing, or a pie with no
 * positive value. The page draws their frame and axes; PowerPoint has no chart of no series.
 */
export function omittedCharts(slides: readonly Pick<MeasuredSlide, 'frames'>[]): OmittedCharts {
  let count = 0
  const pages: number[] = []
  slides.forEach((slide, index) => {
    const here = slide.frames
      .flatMap((frame) => frame.pictures)
      .filter((picture) => picture.kind === 'chart' && !drawable(picture)).length
    if (!here) return
    count += here
    pages.push(index + 1)
  })
  return { count, pages }
}
