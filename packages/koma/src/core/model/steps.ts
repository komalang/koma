import type { Slide } from './deck'
import { resolvePage } from './koma-meaning'

/**
 * The steps a slide shows one at a time while presenting: its boxes' steps,
 * in order, each once (FMT-016). A box that cannot be placed has no step.
 */
export const slideSteps = (slide: Slide): number[] =>
  [
    ...new Set(
      slide.pageLayout !== undefined
        ? [...resolvePage(slide.content.root).steps.values()]
        : slide.content.boxes.flatMap((box) =>
            box.problems.length === 0 && box.step !== undefined ? [box.step] : [],
          ),
    ),
  ].sort((a, b) => a - b)
