import { attr, text, walk } from '../core/lang/tree'
import type { Slide } from '../core/model/deck'

/** Pictures exported with no alt text written, and their pages. */
export interface MissingAlt {
  count: number
  /** Page numbers from 1, in order, each once. */
  pages: number[]
}

/**
 * The pictures on the exported pages that have no alt text written: a figure with no `alt`, PDF
 * figures included, and a picture line with nothing between its brackets (`![](…)`), as
 * Markdown cannot leave its alt unwritten. A figure whose alt is written empty (`alt=""`) is
 * decoration and is not counted. An export says this as a caution only, never as a lint in the
 * editor (AST-001).
 */
export function missingAlt(slides: readonly Pick<Slide, 'content'>[]): MissingAlt {
  let count = 0
  const pages: number[] = []
  slides.forEach((slide, index) => {
    let here = 0
    walk(slide.content.root, (node) => {
      if (node.head !== 'img' || attr(node, 'src') === undefined) return undefined
      const alt = text(node, 'alt')
      if (alt === undefined || (alt.trim() === '' && node.generated !== 'figure-image')) here++
      return undefined
    })
    if (!here) return
    count += here
    pages.push(index + 1)
  })
  return { count, pages }
}
