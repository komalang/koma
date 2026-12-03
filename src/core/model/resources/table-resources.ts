import { wrappedTable } from '../../lang/semantics/tables/table-widths'
import { isElement, type Node, nodes, text, walk } from '../../lang/tree'
import { assetPath } from './resource-path'

export type TableReference =
  | {
      path: string
      line: number | undefined
      error?: never
      widths?: string
      /** The chart reading the file, whose cells are numbers to it (CHT-002). */
      chart?: Node
    }
  | { path?: never; line: number | undefined; error: string; widths?: never }

/**
 * Accept only a portable, document-relative CSV path. This does not access the filesystem.
 * A caller must additionally enforce its own folder capability and file-size limit.
 */
export function csvPath(source: string): string | undefined {
  const path = source.replace(/^(?:\.\/)+/, '')
  if (
    !/\.(?:csv|tsv)$/i.test(path) ||
    path.split('/').some((part) => part.startsWith('.') || part === 'node_modules')
  )
    return undefined
  try {
    return assetPath(path)
  } catch {
    return undefined
  }
}

/**
 * Find authored table references, and the CSV files charts read; Markdown tables and text inside
 * fences are not requests.
 */
export function tableReferences(root: Node): TableReference[] {
  const references: TableReference[] = []
  walk(root, (node) => {
    // A chart's `src` is read as a table's is, so it is loaded and packed the same way (CHT-001).
    if (isElement(node) && text(node, 'name') === 'chart') {
      const source = text(node, 'src')
      const path = source && csvPath(source)
      if (path) references.push({ path, line: node.line, chart: node })
      return
    }
    if (!isElement(node) || text(node, 'name') !== 'table') return
    // A Markdown table wrapped only to give it `widths=` is text, not a reference (TBL-007).
    if (wrappedTable(node)) return
    const source = text(node, 'src')
    const inline = nodes(node).filter((child) => child.head === 'table').length
    if (inline) {
      references.push({
        line: node.line,
        error: 'A table element requires a CSV or TSV source; Markdown tables belong in text',
      })
      return
    }
    const path = source && csvPath(source)
    const widths = text(node, 'widths')
    if (path)
      references.push({ path, line: node.line, ...(widths === undefined ? {} : { widths }) })
    else references.push({ line: node.line, error: 'Table source must be a local CSV or TSV path' })
  })
  return references
}
