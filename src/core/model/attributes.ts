/**
 * The attribute list written in braces after a box's or line's name, `{x=96 y=180 .card #intro}`:
 * assignments, class shorthands and an ID shorthand, in written order, with where each is written for rewriting it.
 */
type DirectiveAttribute =
  | { kind: 'attributeAssignment'; key: string; value: string }
  | { kind: 'class'; value: string }
  | { kind: 'id'; value: string }

const ATTRIBUTE = /([.#])([^\s{}]+)|([A-Za-z_][\w-]*)=(?:"([^"]*)"|([^\s{}"]+))/g

/** An attribute and where it is written: the whole of it, and its value. */
export type LocatedAttribute = DirectiveAttribute & {
  from: number
  to: number
  valueFrom: number
  valueTo: number
}

/** Reads `{x=96 y=180 .card #intro}` into its parts, in written order, each with its place in `text`, for rewriting it (FMT-007). */
export function locateDirectiveAttributes(text: string): LocatedAttribute[] {
  const attributes: LocatedAttribute[] = []
  for (const match of text.matchAll(ATTRIBUTE)) {
    const [whole, sigil, name, key, quoted, bare] = match
    const from = match.index
    const to = from + whole.length
    if ((sigil === '.' || sigil === '#') && name) {
      const kind = sigil === '.' ? 'class' : 'id'
      attributes.push({ kind, value: name, from, to, valueFrom: from + 1, valueTo: to })
    } else if (key) {
      const value = quoted ?? bare ?? ''
      const valueTo = quoted === undefined ? to : to - 1
      attributes.push({
        kind: 'attributeAssignment',
        key,
        value,
        from,
        to,
        valueFrom: valueTo - value.length,
        valueTo,
      })
    }
  }
  return attributes
}
