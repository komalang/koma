/**
 * A page's footnotes (LANG-024): the notes written on it, `[^label]: text`, wherever they are
 * written, gathered in the order written into one place at the foot of the page, which the
 * layout gives, as it gives every slot. The body the layout places ends above it, so they never
 * meet; a body that writes its own place keeps it.
 */
import type { Finding } from '../core'
import { attr, isContainer, isNode, type Node, node, nodes, pct, text, word } from '../tree'

/** Where the footnotes go: across the foot of the page, left of the page number. */
const FOOTNOTES = { x: 5, y: 89.5, w: 68, h: 7.5 } as const

/**
 * Takes every footnote out of `page`, in the order written, before its slots are placed, so a
 * body that held only notes is seen to be empty (LANG-010).
 */
export function takeFootnotes(page: Node): Node[] {
  const notes: Node[] = []
  const take = (holder: Node) => {
    holder.children = holder.children.filter((c) => {
      if (isNode(c) && c.head === 'fn') {
        notes.push(c)
        return false
      }
      // Speaker notes do not supply slide footnotes; all other elements including lines do (LANG-024, INS-017).
      if (isContainer(c) && text(c, 'role') !== 'notes') take(c)
      return true
    })
  }
  take(page)
  return notes
}

/** Puts the notes taken from `page` in its references, a koma made when there is one. */
export function placeFootnotes(
  page: Node,
  notes: Node[],
  findings: Finding[],
  bodiesWithGeometry: ReadonlySet<Node>,
): void {
  if (!notes.length) return
  const seen = new Set<string>()
  for (const fn of notes) {
    const label = text(fn, 'label') ?? ''
    if (seen.has(label)) {
      findings.push(
        fn.line === undefined
          ? { level: 'warning', code: 'duplicate-footnote', detail: label }
          : { level: 'warning', code: 'duplicate-footnote', line: fn.line, detail: label },
      )
    }
    seen.add(label)
  }
  const { x, y, w, h } = FOOTNOTES
  page.children.push(
    node(
      'container',
      [
        ['name', word('references')],
        ['role', word('references')],
        ['x', pct(x)],
        ['y', pct(y)],
        ['w', pct(w)],
        ['h', pct(h)],
      ],
      notes,
    ),
  )
  // The body the layout placed, and the page's own flow (LANG-008), make room for them.
  for (const body of nodes(page).filter(
    (item) =>
      (text(item, 'role') === 'main' && !bodiesWithGeometry.has(item)) ||
      (!item.src && text(item, 'role') === 'flow'),
  )) {
    const top = attr(body, 'y')
    const tall = attr(body, 'h')
    if (
      top?.type === 'length' &&
      tall?.type === 'length' &&
      top.unit === '%' &&
      tall.unit === '%'
    ) {
      const room = y - 1 - top.n
      if (top.n + tall.n > y - 1 && room > 0) {
        body.attrs = body.attrs.map(([key, value]) =>
          key === 'h' ? [key, pct(room)] : [key, value],
        )
      }
    }
  }
}
