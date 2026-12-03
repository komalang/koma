import type { MeasuredSlide } from './measure'

/** Line ends PowerPoint places where drawn but does not hold to their box, and their pages. */
export interface UnheldEnds {
  count: number
  /** Page numbers from 1, in order, each once. */
  pages: number[]
}

/**
 * The ends of lines met off the middle of a box's side (`from-at=`, `to-at=`), which a
 * PowerPoint connector cannot hold (INS-014): a line with both such ends counts two.
 */
export function unheldEnds(slides: readonly Pick<MeasuredSlide, 'frames'>[]): UnheldEnds {
  let count = 0
  const pages: number[] = []
  slides.forEach((slide, index) => {
    const here = slide.frames.reduce((sum, frame) => sum + (frame.connector?.unheld ?? 0), 0)
    if (!here) return
    count += here
    pages.push(index + 1)
  })
  return { count, pages }
}

/** The pages whose flow columns PowerPoint has as boxes written where they are drawn (LYT-023). */
export interface FlowColumnItems {
  count: number
  /** Page numbers from 1, in order, each once. */
  pages: number[]
}

/**
 * The items of flow columns written each where it is drawn (LYT-023): their text no longer flows
 * on into the next column when it is edited in PowerPoint, which the export's notice says.
 */
export function flowColumnItems(slides: readonly Pick<MeasuredSlide, 'frames'>[]): FlowColumnItems {
  let count = 0
  const pages: number[] = []
  slides.forEach((slide, index) => {
    const here = slide.frames.filter((frame) => frame.flowColumn).length
    if (!here) return
    count += here
    pages.push(index + 1)
  })
  return { count, pages }
}
