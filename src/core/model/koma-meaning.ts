/**
 * What the parts of a page of Koma text mean (LANG-017): its title, its short label, its subtitle,
 * and the order it is read in. It is settled from the roles komas have, written or
 * given by their slot names, and from the order they are written; never from where a koma sits,
 * how deep it is, or what its id says. Renderers map what it settles to their own forms, as
 * HTML elements or PowerPoint placeholders; the language itself has none.
 */

import { resolveStepMotion, type StepEffect } from '../lang/semantics/elements/motion'
import { builtinKomaTag, type KomaSemantic } from '../lang/semantics/koma-tags'
import { isElement, type Node, nodes, text } from '../lang/tree'

/** What a koma is to its page, beyond holding text where the page lays it out. */
export type PartRole = KomaSemantic

/**
 * What may stand with a title as one heading: a short label, which introduces it, and a subtitle,
 * which goes on from it, on any page. A cover's authors, affiliations and date are no heading.
 */
const WITH_TITLE: ReadonlySet<string> = new Set(['label', 'subtitle'])

export interface PageMeaning {
  /** Effective appearance groups for authored elements, including nested split regions. */
  steps: ReadonlyMap<Node, number>
  /** The outermost authored elements that enter at their effective steps. */
  entrances: ReadonlyMap<Node, StepEffect>
  /** The page's komas in the order they are read: the order they are written (LANG-013). */
  order: readonly Node[]
  /** The page's title: the first of its komas with the title role. */
  title?: Node
  /**
   * The title with the label written next to it, in reading order: one heading
   * read as a whole. Only the title when nothing stands next to it; empty without a title.
   */
  heading: readonly Node[]
  /** What each of the page's own komas is; a koma not here only lays out what it holds. */
  parts: ReadonlyMap<Node, PartRole>
}

/** Built-in tags carry their own semantics, independent of placement. */
const partOf = (k: Node): PartRole | undefined => {
  const tag = isElement(k) ? text(k, 'name') : undefined
  return k.komaSemantic ?? (tag === undefined ? undefined : builtinKomaTag(tag)?.semantic)
}

/** Settles what the komas of a page are and the order they are read in. */
export function resolvePage(page: Node, defaultEffect?: StepEffect): PageMeaning {
  const { steps, entrances } = resolveStepMotion(page, defaultEffect)
  const order = nodes(page).filter(
    (k) => text(k, 'role') !== 'notes' && (k.src || text(k, 'role') !== 'unplaced'),
  )
  const parts = new Map<Node, PartRole>()
  for (const k of order) {
    const part = partOf(k)
    if (part) parts.set(k, part)
  }
  const at = order.findIndex((k) => parts.get(k) === 'title')
  const title = order[at]
  if (!title) {
    for (const [k, part] of parts) if (part === 'title') parts.delete(k)
    return { order, heading: [], parts, steps, entrances }
  }
  // A koma with the title role is a title only as the page's first.
  for (const [k, part] of parts) if (part === 'title' && k !== title) parts.delete(k)
  const joins = (k: Node | undefined) => k !== undefined && WITH_TITLE.has(parts.get(k) ?? '')
  let from = at
  while (joins(order[from - 1])) from--
  let to = at + 1
  while (joins(order[to])) to++
  return { order, title, heading: order.slice(from, to), parts, steps, entrances }
}
