/**
 * Where a link on a slide leads, for following it from the editing canvas and the preview
 * (LANG-024): the web or mail, a page of the deck, or nowhere. Only `http`, `https` and `mailto`
 * leave the deck; any other scheme (`javascript:`, `file:`, `data:` and the rest) is never
 * followed. An in-deck link is `#3`, the page by its number as the HTML export addresses it, or
 * `#name`, the page that has or holds the id `name`.
 */
import { type Node, text, walk } from '../lang/tree'

export type LinkTarget =
  | { kind: 'web'; url: string }
  | { kind: 'page'; index: number }
  | { kind: 'refused'; href: string }

const LEAVES = new Set(['http', 'https', 'mailto'])

const hasId = (root: Node, id: string) => {
  let found = false
  walk(root, (n) => {
    if (text(n, 'id') === id) found = true
    return found ? false : undefined
  })
  return found
}

/** Where `href` leads, among `pages` (each with its tree's root). */
export function linkTarget(
  href: string,
  pages: readonly { content: { root: Node } }[] = [],
): LinkTarget {
  const written = href.trim()
  if (written.startsWith('#')) {
    let name = written.slice(1)
    try {
      name = decodeURIComponent(name)
    } catch {
      return { kind: 'refused', href }
    }
    if (/^\d+$/.test(name)) {
      const index = Number(name) - 1
      return index >= 0 && index < pages.length
        ? { kind: 'page', index }
        : { kind: 'refused', href }
    }
    const index = name ? pages.findIndex((page) => hasId(page.content.root, name)) : -1
    return index >= 0 ? { kind: 'page', index } : { kind: 'refused', href }
  }
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(written)?.[1]?.toLowerCase()
  if (!scheme || !LEAVES.has(scheme)) return { kind: 'refused', href }
  try {
    return { kind: 'web', url: new URL(written).href }
  } catch {
    return { kind: 'refused', href }
  }
}
