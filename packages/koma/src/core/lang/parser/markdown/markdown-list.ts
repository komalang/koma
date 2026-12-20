/** A list in a box's text, its items nested by indent. */

import { type Child, type Node, node } from '../../tree'
import { parseInline } from './markdown-inline'

export interface Entry {
  indent: number
  ordered: boolean
  from?: number | undefined
  /** Source range of the whole item, including any indented continuation lines. */
  at?: { from: number; to: number } | undefined
  text: string
  /** Reads the item's words, recording their marks where the reader is asked to. */
  read: (text: string) => Child[]
}

export function buildList(entries: readonly Entry[], orderedItems?: Map<number, number>): Node {
  const first = entries[0] ?? { indent: 0, ordered: false, text: '', read: parseInline }
  const root = node(first.ordered ? 'ol' : 'ul')
  const open = [{ indent: first.indent, list: root }]
  for (const e of entries) {
    while (open.length > 1 && e.indent < (open.at(-1)?.indent ?? 0)) open.pop()
    let top = open.at(-1) ?? { indent: 0, list: root }
    const last = top.list.children.at(-1)
    if (e.indent > top.indent && last && typeof last !== 'string') {
      const sub = node(e.ordered ? 'ol' : 'ul')
      last.children.push(sub)
      top = { indent: e.indent, list: sub }
      open.push(top)
    }
    // An item's words are a paragraph, as Markdown's are when read (ADR-0014).
    const item = node('li', [], [node('p', [], e.read(e.text))])
    if (e.at) item.at = e.at
    top.list.children.push(item)
    if (orderedItems && e.from !== undefined && top.list.head === 'ol')
      orderedItems.set(e.from, top.list.children.length)
  }
  return root
}
