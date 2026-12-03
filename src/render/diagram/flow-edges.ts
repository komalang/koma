/**
 * Where a flow with a written gap meets the edges of what holds it (LANG-033): which elements keep
 * their inside apart from their edge, and which blocks lose their space at it.
 */

import { type Node, text } from '../../core/lang/tree'
import { type FlowEdges, free, type KomaContext, surfaced } from '../koma/koma-flow'

/** Looks that draw a ground with room inside it, as `tag` does in the shipped themes. */
const EDGED_LOOKS = ['chip', 'tag']

/** A length that is not zero. */
const nonZero = (value: string | undefined) =>
  value !== undefined && !/^[+-]?0*\.?0*(?:[a-z%]*)$/iu.test(value.trim())

/** The top and the bottom of a one-to-four value box shorthand. */
const blockSides = (values: readonly string[]) => [values[0], values[2] ?? values[0]]

/** Whether a border shorthand draws a line: a style that shows, at a width that is not zero. */
const drawsLine = (value: string) => {
  const parts = value.trim().split(/\s+/u)
  if (parts.some((part) => /^(?:none|hidden)$/iu.test(part))) return false
  if (
    !parts.some((part) => /^(?:solid|dashed|dotted|double|groove|ridge|inset|outset)$/iu.test(part))
  )
    return false
  const width = parts.find((part) => /^[+-]?[\d.]/u.test(part))
  return width === undefined || nonZero(width)
}

/**
 * Whether an element's own style sets its block edges apart from its blocks, so their space does
 * not pass through: padding or a line above or below that is not zero. Padding or a line on a
 * side only, or rounded corners, do not.
 */
function blockEdged(style: string): boolean {
  for (const declaration of style.split(';')) {
    const at = declaration.indexOf(':')
    if (at < 0) continue
    const name = declaration.slice(0, at).trim().toLowerCase()
    const value = declaration.slice(at + 1).trim()
    const values = value.split(/\s+/u)
    if (name === 'padding' && blockSides(values).some(nonZero)) return true
    if (/^padding-(?:top|bottom|block(?:-start|-end)?)$/u.test(name) && values.some(nonZero))
      return true
    if (/^border(?:-top|-bottom|-block(?:-start|-end)?)?$/u.test(name) && drawsLine(value))
      return true
    if (name === 'border-width' && blockSides(values).some(nonZero)) return true
    if (/^border(?:-top|-bottom)-width$/u.test(name) && nonZero(value)) return true
    if (
      name === 'border-style' &&
      blockSides(values).some((v) => v && !/^(?:none|hidden)$/iu.test(v))
    )
      return true
  }
  return false
}

/**
 * Whether an element keeps its inside apart from its edge (LANG-033): a surface, a look with room
 * inside, or padding or a line above or below. A class from the deck's CSS is not seen here, so
 * an element that has only such a class counts as plain.
 */
const edged = (k: Node) =>
  surfaced(k) ||
  (text(k, 'class') ?? '').split(/\s+/u).some((c) => EDGED_LOOKS.includes(c)) ||
  blockEdged(text(k, 'style') ?? '')

/**
 * Which of `k`'s own blocks lose their space at its edge (LANG-033): in a gap flow, a plain
 * element (no padding, line or surface) is measured by its content, so the space above its first
 * block and below its last, however deep through plain elements, is taken away. An element with
 * an edge of its own keeps its inside as it is anywhere.
 */
export function edgesOf(k: Node, cx: KomaContext, gap: boolean): FlowEdges {
  const plain = k.src?.kind === 'element' && !free(k) && !edged(k)
  const top = plain && (cx.gapFlow === true || (cx.trimTop === true && cx.flow?.[0] === k))
  const bottom = plain && (cx.gapFlow === true || (cx.trimBottom === true && cx.flow?.at(-1) === k))
  return { gap, top, bottom }
}

/** The mark of the edges an element takes its blocks' space away at (slide.css). */
export const trimMark = (edges: FlowEdges) => {
  const words = [...(edges.top ? ['top'] : []), ...(edges.bottom ? ['bottom'] : [])]
  return words.length ? ` data-trim="${words.join(' ')}"` : ''
}
