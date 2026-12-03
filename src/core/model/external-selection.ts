import { changeBetween } from '../lang/format/text-difference'
import { SLOT_NAMES } from '../lang/parser/tag'
import { readWritten } from '../lang/text'
import { isElement, type Node, nodes, text, walk } from '../lang/tree'

type Entry = { node: Node; page: Node; pageIndex: number; parents: Node[] }

/** Source ownership is checked independently of generated layout wrappers and sibling ordinals. */
function entries(source: string): { elements: Entry[]; ids: string[]; pageCount: number } {
  const found: Entry[] = [],
    ids: string[] = []
  const root = readWritten(source).tree
  walk(root, (node) => {
    const id = text(node, 'id')
    if (id) ids.push(id)
    return undefined
  })
  for (const [pageIndex, page] of nodes(root).entries()) {
    const visit = (node: Node, parents: Node[]) => {
      if (isElement(node)) found.push({ node, page, pageIndex, parents })
      for (const child of nodes(node)) visit(child, isElement(node) ? [...parents, node] : parents)
    }
    visit(page, [])
  }
  return { elements: found, ids, pageCount: nodes(root).length }
}

/**
 * A clean file update can retain a logical element, not prove the history of its bytes.
 * Matching ids require unchanged tag boundaries and ownership; anonymous edited elements
 * must be unique official slots. Never use a sibling ordinal as identity evidence.
 */
export function externalSelection(
  before: string,
  after: string,
  slideFrom: number,
  nextSlideFrom: number,
): (node: Node, candidate: Node, identified: boolean) => boolean {
  const oldSource = entries(before),
    nextSource = entries(after)
  const old = oldSource.elements,
    next = nextSource.elements
  const raw = (source: string, node: Node) =>
    node.src ? source.slice(node.src.from, node.src.to) : undefined
  const same = (a: Node, b: Node, aEntry: Entry, bEntry: Entry, identified: boolean) => {
    const left = a.src,
      right = b.src
    if (!left || !right || left.form !== right.form) return false
    if (
      before.slice(left.head.from, left.head.to) !== after.slice(right.head.from, right.head.to) ||
      before.slice(left.body.to, left.to) !== after.slice(right.body.to, right.to)
    )
      return false
    const peers = (all: Entry[], entry: Entry) =>
      all.filter(
        (other) => other.page === entry.page && other.parents.at(-1) === entry.parents.at(-1),
      )
    const name = text(a, 'name')
    const singleton =
      aEntry.parents.length === 0 &&
      bEntry.parents.length === 0 &&
      name &&
      SLOT_NAMES.has(name) &&
      text(b, 'name') === name
    const oldPeers = peers(old, aEntry),
      newPeers = peers(next, bEntry)
    if (
      singleton &&
      (oldPeers.filter((entry) => text(entry.node, 'name') === name).length !== 1 ||
        newPeers.filter((entry) => text(entry.node, 'name') === name).length !== 1)
    )
      return false
    if (left.form === 'open' && !before.slice(left.body.to, left.to).trimEnd().endsWith(']'))
      return false
    const id = text(a, 'id')
    if (id || text(b, 'id'))
      return (
        !!id &&
        id === text(b, 'id') &&
        oldSource.ids.filter((value) => value === id).length === 1 &&
        nextSource.ids.filter((value) => value === id).length === 1
      )
    if (singleton) return true
    return (
      identified &&
      raw(before, a) === raw(after, b) &&
      oldPeers.filter((entry) => raw(before, entry.node) === raw(before, a)).length === 1 &&
      newPeers.filter((entry) => raw(after, entry.node) === raw(after, b)).length === 1
    )
  }
  return (node, candidate, identified) => {
    const a = old.find((entry) => entry.node.src?.from === slideFrom + (node.src?.from ?? -1)),
      b = next.find((entry) => entry.node.src?.from === nextSlideFrom + (candidate.src?.from ?? -1))
    if (
      !a ||
      !b ||
      a.pageIndex !== b.pageIndex ||
      text(a.page, 'id') !== text(b.page, 'id') ||
      a.parents.length !== b.parents.length
    )
      return false
    const pageId = text(a.page, 'id')
    if (
      pageId &&
      (oldSource.ids.filter((id) => id === pageId).length !== 1 ||
        nextSource.ids.filter((id) => id === pageId).length !== 1)
    )
      return false
    // An anonymous page needs surviving source boundaries, not just the same ordinal.
    // Otherwise deleting or exchanging pages could move a singleton slot selection to another page.
    if (!pageId) {
      const change = changeBetween(before, after),
        left = a.page.src,
        right = b.page.src
      if (!left || !right || oldSource.pageCount !== nextSource.pageCount) return false
      if (change) {
        if (
          (change.from <= left.from && change.to > left.from) ||
          (change.from < left.to && change.to >= left.to)
        )
          return false
        const delta = change.insert.length - (change.to - change.from)
        const implicitStart = left.from === 0 && left.head.from === 0 && change.to === 0
        const from = left.from + (!implicitStart && change.to <= left.from ? delta : 0)
        const to = left.to + (change.to <= left.to ? delta : 0)
        if (from !== right.from || to !== right.to) return false
      }
    }
    for (let index = 0; index < a.parents.length; index++) {
      const parent = a.parents[index],
        nextParent = b.parents[index]
      const aParent = old.find((entry) => entry.node === parent),
        bParent = next.find((entry) => entry.node === nextParent)
      if (
        !parent ||
        !nextParent ||
        !aParent ||
        !bParent ||
        !same(parent, nextParent, aParent, bParent, true)
      )
        return false
    }
    return same(a.node, b.node, a, b, identified)
  }
}
