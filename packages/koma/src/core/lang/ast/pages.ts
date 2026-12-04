import type { Line } from '../parser/lines'
import type { positionIndex } from './position'
import type { AstDocument, AstPage } from './tree'

/** Group only scanner-owned boundaries; preserve document preamble outside all pages. */
export function groupPages(
  source: string,
  root: AstDocument,
  lines: readonly Line[],
  locations: ReturnType<typeof positionIndex>,
): void {
  const starts: { line: Line; explicit: boolean }[] = []
  for (const line of lines) {
    if (line.kind === 'page') starts.push({ line, explicit: true })
    else if (
      !starts.length &&
      ((line.kind === 'front' && line.of === 'page' && line.edge === 'open') ||
        line.kind === 'one' ||
        line.kind === 'open' ||
        line.kind === 'close' ||
        line.kind === 'text' ||
        line.kind === 'fenced' ||
        line.kind === 'literal' ||
        (line.kind === 'notes' && line.block) ||
        (line.kind === 'memo' && line.block))
    )
      starts.push({ line, explicit: false })
  }
  if (!starts.length) return
  const children = root.children
  root.children = []
  let cursor = 0
  for (const [index, { line, explicit }] of starts.entries()) {
    while (
      cursor < children.length &&
      (children[cursor]?.position.start.offset ?? Infinity) < line.from
    ) {
      const child = children[cursor++]
      if (child) root.children.push(child)
    }
    const end = starts[index + 1]?.line.from ?? source.length
    const pageChildren: AstPage['children'] = []
    while (
      cursor < children.length &&
      (children[cursor]?.position.start.offset ?? Infinity) < end
    ) {
      const child = children[cursor++]
      if (child) pageChildren.push(child)
    }
    // The terminal empty source line belongs to the final page, including an empty last page.
    if (index === starts.length - 1) pageChildren.push(...children.slice(cursor))
    // The scanner reads at most one complete settings block on a page; a later one is blocked.
    const settings = pageChildren.find((node) => node.type === 'settings' && node.scope === 'page')
    // The first page needs no +++ before its settings (LANG-020); its body still follows them.
    const bodyFrom =
      explicit || settings
        ? Math.min(source.length, (settings?.position.end.offset ?? line.to) + 1)
        : line.from
    root.children.push({
      type: 'page',
      ...(explicit ? { boundary: locations.range(line.from, line.to) } : {}),
      body: locations.range(bodyFrom, end),
      children: pageChildren,
      position: locations.range(line.from, end),
    })
  }
}
