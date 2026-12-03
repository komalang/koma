import type { Node } from '../lang/tree'
import { externalSelection } from './external-selection'

/** Actual accepted writer ranges, before any snapshot-to-text minimal diff is made. */
export interface SelectionEdit {
  before: string
  after: string
  kind: 'source' | 'writer' | 'external' | 'snapshot'
  changes: readonly { from: number; to: number; insert: string }[]
}

export type SelectionFollow = (before: Node, after: Node, identified: boolean) => boolean

/** Raw source edits keep both mapped boundaries; known writers may move identified nodes. */
export function survivingKoma(
  edits: readonly (SelectionEdit | undefined)[],
  before: string | undefined,
  after: string | undefined,
  slideFrom: number,
  nextSlideFrom = slideFrom,
): SelectionFollow {
  const edit = edits.find((edit) => edit && edit.before === before && edit.after === after)
  if (edit?.kind === 'external' && before !== undefined && after !== undefined)
    return externalSelection(before, after, slideFrom, nextSlideFrom)
  return (node, next, identified) => {
    if (!edit) return before === after && identified
    if (edit.kind === 'snapshot') return false
    if (identified && edit.kind === 'writer') return true
    const src = node.src
    if (!src || !next.src) return false
    const from = slideFrom + src.from,
      to = slideFrom + src.to
    if (
      !edit.changes.every(
        (change) =>
          change.to <= from || change.from >= to || (change.from > from && change.to < to),
      )
    )
      return false
    let mappedFrom = from,
      mappedTo = to
    for (const change of edit.changes) {
      const delta = change.insert.length - (change.to - change.from)
      if (change.to <= from) mappedFrom += delta
      if (change.to < to || (change.to === to && change.from < to)) mappedTo += delta
    }
    return mappedFrom === nextSlideFrom + next.src.from && mappedTo === nextSlideFrom + next.src.to
  }
}
