import { type Node, textOf, walk } from '../lang/tree'
import type { Document, Range, SlideContent } from './deck'
import { perSlide } from './per-slide'

export interface MathRange extends Range {
  /** `from` is the opening `$` or `$$`; `to` the end of the closing one, or of the content when unclosed. */
  tex: string
  display: boolean
}

/** Formulas within a content node, in its unchanged local coordinate space. */
export function contentMath(root: Node): MathRange[] {
  const found: MathRange[] = []
  walk(root, (n) => {
    if (n.head !== 'math' && n.head !== 'eq') return undefined
    const { from = 0, to = 0 } = n.at ?? {}
    found.push({ from, to, tex: textOf(n), display: n.head === 'eq' })
    return false
  })
  // A figure keeps its caption after its pictures, so the tree's order is not always the text's.
  return found.sort((a, b) => a.from - b.from)
}

const slideMath = ({ root }: SlideContent) => contentMath(root)

/** Every formula in the deck, in document order, with positions in the deck. */
export function findMath(deck: Document): MathRange[] {
  return perSlide(deck, slideMath)
}
