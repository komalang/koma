/**
 * Fenced code blocks, read one way for colouring, diagrams and drawing: the
 * language is the first word of the info string, the rest of it is options,
 * and the body is the code between the fences.
 */
import { type Node, text, textOf, walk } from '../../core/lang/tree'
import type { Document } from '../../core/model/deck'

export interface Fence {
  /** The fence's language name, or '' when it has none. */
  language: string
  /** The rest of the info string, where options go (CODE-001). */
  meta: string
  body: string
}

/** A fence of the core tree: `pre` but for indented code (CODE-001). */
const isFence = (n: Node) => n.head === 'pre' && text(n, 'indented') !== 'true'

/** The fenced code blocks of a slide's tree, in the order they are written. */
export function fencesIn(root: Node): Node[] {
  const found: Node[] = []
  walk(root, (n) => {
    if (isFence(n)) found.push(n)
    return undefined
  })
  // A figure keeps its caption after its pictures, so the tree's order is not always the text's.
  return found.sort((a, b) => (a.at?.from ?? 0) - (b.at?.from ?? 0))
}

/** A fence's language, options and code. */
export const fenceOf = (n: Node): Fence => ({
  language: text(n, 'lang') ?? '',
  meta: text(n, 'meta') ?? '',
  body: textOf(n),
})

/** Every fenced code block in the deck, in order. */
export const fencesOf = (deck: Document): Fence[] =>
  deck.slides.flatMap((slide) => fencesIn(slide.content.root).map(fenceOf))
