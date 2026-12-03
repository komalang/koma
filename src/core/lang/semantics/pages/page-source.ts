import type { AstDocument } from '../../ast/tree'
import { parseKoma } from '../../parser'

/** Concrete page ownership and its editable lines; boundary whitespace remains in the source. */
export function pageSourceViews(source: string, tree: AstDocument = parseKoma(source)) {
  return tree.children
    .filter((node) => node.type === 'page')
    .map((page) => {
      const start = page.boundary
        ? Math.min(source.length, page.boundary.end.offset + 1)
        : page.position.start.offset
      let from = start,
        to = page.position.end.offset
      while (from < to) {
        const end = source.indexOf('\n', from)
        const lineEnd = end < 0 ? to : Math.min(to, end)
        if (source.slice(from, lineEnd).trim()) break
        from = end < 0 ? to : Math.min(to, end + 1)
      }
      while (to > from) {
        let end = to
        if (source[end - 1] === '\n') end--
        if (source[end - 1] === '\r') end--
        const begin = Math.max(from, source.lastIndexOf('\n', end - 1) + 1)
        if (source.slice(begin, end).trim()) {
          to = end
          break
        }
        to = begin
      }
      return {
        ownerFrom: page.position.start.offset,
        ...(page.boundary
          ? { boundary: { from: page.boundary.start.offset, to: page.boundary.end.offset } }
          : {}),
        from,
        to: Math.max(from, to),
      }
    })
}
