/**
 * Komas followed as the text changes (LANG-016): the canvas holds komas by where they are in the
 * page's list, which a koma added or taken out before them shifts. Each is found again by its
 * `#id`, else by its name and its order among the page's komas of that name.
 */
import { type Child, type Node, nodes, text } from '../lang/tree'
import type { Box, Slide } from './deck-types'
import type { SelectionFollow } from './selection-edit'

type Koma = Pick<Box, 'node' | 'id'>

/** A koma's name for following it: the one written in its tag, else `box`. */
const nameOf = (box: Koma) => text(box.node, 'name') ?? 'box'

/** Which of the komas of the same name `index` is, counted from the page's first. */
const orderOf = (boxes: readonly Koma[], index: number) => {
  const name = boxes[index] && nameOf(boxes[index] as Koma)
  return boxes.slice(0, index).filter((box) => nameOf(box) === name).length
}

/** Source offsets and line numbers change on reorder; the node's content and attributes do not. */
const identity = (child: Child): unknown =>
  typeof child === 'string' ? child : [child.head, child.attrs, child.children.map(identity)]
const contentKey = (box: Koma) => JSON.stringify(identity(box.node))

/** Where each of `chosen`, indexes into `before`, is in `after`; those not found are let go. */
export function followKomas(
  before: readonly Koma[],
  chosen: readonly number[],
  after: readonly Koma[],
  mayFollow?: SelectionFollow,
): number[] {
  const keys = new Map<Koma, string>()
  const keyOf = (box: Koma) => {
    let key = keys.get(box)
    if (key === undefined) {
      key = contentKey(box)
      keys.set(box, key)
    }
    return key
  }
  return chosen.flatMap((index) => {
    const box = before[index]
    if (!box) return []
    if (box.id) {
      if (
        before.filter((other) => other.id === box.id).length !== 1 ||
        after.filter((other) => other.id === box.id).length !== 1
      )
        return []
      const found = after.findIndex((other) => other.id === box.id)
      const candidate = after[found]
      return candidate && (!mayFollow || mayFollow(box.node, candidate.node, true)) ? [found] : []
    }
    const name = nameOf(box)
    const similar = (other: Koma) => !other.id && nameOf(other) === name
    const oldPeers = before.filter(similar)
    const newPeers = after.filter(similar)
    const key = keyOf(box)
    const oldMatches = oldPeers.filter((other) => keyOf(other) === key)
    const newMatches = newPeers.filter((other) => keyOf(other) === key)
    // A unique unchanged node identifies the same target across stacking operations and Undo.
    if (oldMatches.length === 1 && newMatches.length === 1) {
      const found = after.indexOf(newMatches[0] as Koma)
      const candidate = after[found]
      return candidate && (!mayFollow || mayFollow(box.node, candidate.node, true)) ? [found] : []
    }
    // A changed duplicate count alone is not identity. Exact transaction ranges may still
    // validate the same ordinal below; without that evidence, release ambiguous selection.
    if (
      (oldMatches.length > 1 || newMatches.length > 1) &&
      oldMatches.length !== newMatches.length &&
      !mayFollow
    )
      return []
    // A removed anonymous sibling changes ordinals. If identity is ambiguous, release the
    // selection rather than applying the next action to an unrelated box.
    if (oldPeers.length !== newPeers.length) return []
    // The canvas supplies transaction evidence before permitting an edited ordinal fallback.
    const order = orderOf(before, index)
    const found = after.findIndex(
      (other, at) => !other.id && nameOf(other) === name && orderOf(after, at) === order,
    )
    const candidate = after[found]
    // Do not follow an ordinal onto a different old sibling that is still identifiable.
    if (
      candidate &&
      keyOf(candidate) !== key &&
      oldPeers.some((other) => other !== box && keyOf(other) === keyOf(candidate))
    )
      return []
    return candidate && (!mayFollow || mayFollow(box.node, candidate.node, false)) ? [found] : []
  })
}

type OwnedKoma = Koma & { from: number; parent: OwnedKoma | undefined }

/** Source ownership, skipping generated wrappers without merging children of different parents. */
function ownedKomas(slide: Slide): OwnedKoma[] {
  const found: OwnedKoma[] = []
  const visit = (node: Node, parent: OwnedKoma | undefined) => {
    const from = node.src?.from
    let owner = parent
    if (node !== slide.content.root && node.head === 'container' && from !== undefined) {
      const id = text(node, 'id')
      owner = { node, from, parent, ...(id === undefined ? {} : { id }) }
      found.push(owner)
    }
    for (const child of nodes(node)) visit(child, owner)
  }
  visit(slide.content.root, undefined)
  return found
}

/** Follow each parent first, then match only its own direct children (LANG-016). */
export function followInnerKoma(
  before: Slide,
  at: number,
  after: Slide,
  mayFollow?: SelectionFollow,
): number | undefined {
  if (before.content.boxes.some((box) => box.from === at)) return undefined
  const old = ownedKomas(before),
    next = ownedKomas(after)
  const selected = old.find((box) => box.from === at)
  if (!selected) return undefined
  const path: OwnedKoma[] = []
  for (let entry: OwnedKoma | undefined = selected; entry; entry = entry.parent) path.unshift(entry)
  let parent: OwnedKoma | undefined
  for (const entry of path) {
    const oldPeers = old.filter((box) => box.parent === entry.parent)
    const newPeers = next.filter((box) => box.parent === parent)
    const key = entry.id ? undefined : contentKey(entry)
    const same = (box: OwnedKoma) =>
      entry.id ? box.id === entry.id : !box.id && contentKey(box) === key
    // Identical anonymous parents/children have no unique identity. An ordinal must not turn
    // a reorder in one parent into a selection of the same-looking child in another.
    if (oldPeers.filter(same).length > 1 || newPeers.filter(same).length > 1) return undefined
    const [found] = followKomas(oldPeers, [oldPeers.indexOf(entry)], newPeers, mayFollow)
    parent = found === undefined ? undefined : newPeers[found]
    if (!parent) return undefined
  }
  return parent && !after.content.boxes.some((box) => box.from === parent.from)
    ? parent.from
    : undefined
}
