/**
 * Version-checked attribute editing (ADR-0020): a target and an operation on the
 * version of the text the caller read, turned into the least change, or refused with the reason.
 * The caller says how a version is computed (the command line hashes the file's bytes); here it
 * is only compared, so the core needs no hashing of its own.
 */

import { withImage } from './format/figure-edit'
import { PICTURE_ATTRIBUTES } from './semantics/project-box'
import { type SourceTarget, sourceTargetsAt } from './semantics/target'
import { readWritten, setAttrs, type TextChange } from './text'
import { pictureTag, text, type Value } from './tree'

/** What is done to the koma: for now its attributes, written in its tag (LANG-004, LANG-014). */
export type EditOp = { attrs: Readonly<Record<string, Value | null>> }

export type EditResult =
  | { ok: true; change: TextChange }
  | { ok: false; reason: 'stale' | 'no-target' | 'not-in-brackets' }
  | { ok: false; reason: 'ambiguous-target'; count: number }

/**
 * `op` done to the koma `target` names in `doc`, if `doc` is still at `base`.
 * A missing or different version is refused, not searched again: what the
 * caller saw may no longer be what the target names there.
 * Range targets use the exact current reader Source span in this text. Hosts must
 * advance the version whenever text changes and recheck it before accepting a queued result.
 */
export function editText(
  doc: { text: string; version: string },
  base: string,
  target: SourceTarget,
  op: EditOp,
): EditResult {
  if (typeof base !== 'string' || !base || typeof doc.version !== 'string' || base !== doc.version)
    return { ok: false, reason: 'stale' }
  const found = sourceTargetsAt(readWritten(doc.text).tree, target)
  const koma = found[0]
  if (!koma) return { ok: false, reason: 'no-target' }
  if (found.length > 1) return { ok: false, reason: 'ambiguous-target', count: found.length }
  // A figure's picture's `src`, `alt` and `crop` are written on its `[image]` (LANG-034).
  const entries = Object.entries(op.attrs)
  const picture = koma.picture
    ? Object.fromEntries(entries.filter(([key]) => PICTURE_ATTRIBUTES.has(key)))
    : {}
  const own = Object.fromEntries(entries.filter(([key]) => !(key in picture)))
  const changes = [
    ...(Object.keys(own).length ? [setAttrs(doc.text, koma, own)] : []),
    ...(Object.keys(picture).length ? [setAttrs(doc.text, pictureTag(koma), picture)] : []),
  ]
  if (!changes.length || changes.some((change) => !change))
    return { ok: false, reason: 'not-in-brackets' }
  const [first, second] = changes as TextChange[]
  if (!first) return { ok: false, reason: 'not-in-brackets' }
  // A figure with no picture yet gets an `[image]` for one, not the old form's attributes.
  const fresh =
    !second &&
    koma.src &&
    text(koma, 'name') === 'figure' &&
    !koma.picture &&
    !koma.writtenAs &&
    text(koma, 'src') === undefined &&
    entries.some(([key, value]) => PICTURE_ATTRIBUTES.has(key) && value !== null)
  if (fresh && koma.src) return { ok: true, change: withImage(doc.text, koma.src, first) }
  if (!second) return { ok: true, change: first }
  // The figure's tag comes before its image's: one change spans both.
  const between = doc.text.slice(first.to, second.from)
  return {
    ok: true,
    change: { from: first.from, to: second.to, insert: first.insert + between + second.insert },
  }
}
