/**
 * Edits that give a figure its picture (LANG-034): a figure with no `[image]` yet gets one for
 * the `src`, `alt` or `crop` an edit sets, rather than the old form's attributes on its tag.
 */
import {
  bodyWritten,
  figureWithImage,
  fromLineStart,
  lineEndAfter,
  oneLineEnd,
} from '../semantics/figure-checks'
import type { TextChange } from '../text'
import type { Node } from '../tree'

/**
 * The change that writes a figure's new picture attribute as `[image]` or `[figure]` holding one:
 * an uncaptioned empty `[figure]` becomes `[image]`, a captioned one wraps the picture in an
 * `[image]` child, as one change over the whole element (LANG-034).
 */
export function withImage(text: string, shell: NonNullable<Node['src']>, change: TextChange) {
  const set = text.slice(0, change.from) + change.insert + text.slice(change.to)
  const delta = change.insert.length - (change.to - change.from)
  const moved = {
    ...shell,
    head: { from: shell.head.from, to: shell.head.to + delta },
    body: { from: shell.body.from + delta, to: shell.body.to + delta },
    to: shell.to + delta,
  }
  const fix = bodyWritten(set, moved)
    ? figureWithImage(set, moved)
    : set.slice(moved.head.from, moved.head.to).startsWith('figure')
      ? { from: moved.head.from, to: moved.head.from + 'figure'.length, insert: 'image' }
      : undefined
  if (!fix) return change
  const fixed = set.slice(0, fix.from) + fix.insert + set.slice(fix.to)
  // The whole element with its line's end, as one element replaced by another.
  const close = oneLineEnd(text, shell)
  const to = close + lineEndAfter(text, close).length
  return fromLineStart(text, {
    from: shell.from,
    to,
    insert: fixed.slice(shell.from, fixed.length - (text.length - to)),
  })
}
