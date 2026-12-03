/**
 * The source containers a target names, for every caller that edits a source container it was told of rather than one it
 * holds (ADR-0020, LANG-016): an id anywhere, a page/name/nth, or an exact authored element span.
 * These targets belong to the caller's checked source version, never a persistent tree index.
 */
import { isContainer, type Node, nodes, text, walk } from '../tree'

export type SourceTarget =
  | { id: string }
  | { page: number; name: string; nth?: number }
  /** Exact current reader Source.from/to in the version checked by the editing caller. */
  | { range: { from: number; to: number } }

/** A source container's name: its slot or own name, `notes`, or `box` when it is written without one. */
const nameOf = (k: Node) => text(k, 'name') ?? (text(k, 'role') === 'notes' ? 'notes' : 'box')

/** The source containers `target` names in `tree`, in the order written: none, one, or more than one. */
export function sourceTargetsAt(tree: Node, target: SourceTarget): Node[] {
  if ('range' in target) {
    const { from, to } = target.range
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to <= from) return []
    const found: Node[] = []
    walk(tree, (node) => {
      if (node.src?.kind === 'element' && node.src.from === from && node.src.to === to)
        found.push(node)
    })
    return found
  }
  if ('id' in target) {
    const found: Node[] = []
    walk(tree, (k) => {
      if (k.src && text(k, 'id') === target.id) found.push(k)
      return true
    })
    return found
  }
  // A page's komas are the ones written on it (pages count from 1), in the order written: its own
  // children, and those the reader put into a koma it made itself, as the body holding the flow.
  // A koma written inside another written koma is that koma's, not the page's.
  const page = nodes(tree)[target.page - 1]
  const owned = (k: Node): Node[] => {
    if (!isContainer(k)) return []
    // Generated body/split wrappers do not own source. Stop at the first authored
    // parent so its children never become page-level targets merely by nesting.
    return k.src ? [k] : nodes(k).flatMap(owned)
  }
  const written = (page ? nodes(page) : []).flatMap(owned)
  const named = written
    .filter((k) => nameOf(k) === target.name)
    .sort((a, b) => (a.src?.from ?? 0) - (b.src?.from ?? 0))
  if (target.nth === undefined) return named
  const one = named[target.nth - 1]
  return one ? [one] : []
}
