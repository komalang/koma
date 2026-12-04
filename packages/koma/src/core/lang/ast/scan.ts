import type { Line, Scan } from '../parser/lines'
import type { YamlSource } from '../parser/yaml-blocks'
import type { Source } from '../tree'
import type {
  AstChild,
  AstDocument,
  AstElement,
  AstPage,
  AstRaw,
  AstSettings,
  AstSourceLine,
} from './tree'

/**
 * The classified lines a concrete syntax tree was read from, collected from the tree alone
 * (LANG-013). Every authored line is owned by exactly one node, in source order, so this is
 * total: the semantic reader projects any `.koma` source through the Koma AST, including recovering
 * and invalid input.
 */
export function astScan(_source: string, tree: AstDocument): Scan {
  const lines: Line[] = []
  const visit = (nodes: readonly AstChild[]) => {
    for (const node of nodes)
      if (
        node.type === 'page' ||
        node.type === 'settings' ||
        node.type === 'notes' ||
        node.type === 'memo'
      )
        visit(node.children)
      else if (node.type === 'sourceLine') lines.push(node.data.line)
      else if (node.type === 'element') {
        lines.push(node.data.line)
        if (node.data.close) {
          visit(node.children)
          lines.push(node.data.close)
        }
      }
  }
  visit(tree.children)
  return { lines, openFence: tree.data.openFence }
}

/** What the Koma AST says about one authored line, as the semantic projection reads it. */
export interface ProjectedLine {
  line: Line
  /**
   * The opening line of the innermost block element whose brackets enclose the line: an
   * element's own closing line is enclosed by it; a line outside every block has none.
   */
  enclosing: number | undefined
  /**
   * The tree's own text for the line: a source line's node, and the raw text a block's closing
   * line holds before its bracket.
   */
  written: AstSourceLine | AstRaw | undefined
  /** The element the line opens or is, by its authored source range. */
  element: Source | undefined
}

/** A complete settings block, read whole from its YAML: its fences come as lines of their own. */
interface ProjectedSettings {
  source: YamlSource
  /** The lines between its fences. */
  lines: readonly Line[]
}

/** Presenter notes, read whole (LANG-029): opaque source after their opening line. */
export interface ProjectedNotes {
  /** The `"""` line that opens them. */
  open: ProjectedLine
  from: number
  to: number
  body: { from: number; to: number }
  closed: boolean
  /** How many authored lines they hold, the opening one included. */
  lines: number
}

/** A memo, read whole (LANG-048): its opening line's attributes and its opaque text. */
export interface ProjectedMemo {
  /** The `:::` line that opens it. */
  open: ProjectedLine
  from: number
  to: number
  head: { from: number; to: number }
  body: { from: number; to: number }
  closed: boolean
  /** How many authored lines it holds, the opening one included. */
  lines: number
}

/** What the semantic projection is given, node by node, in source order. */
export interface ProjectVisitor {
  line(line: ProjectedLine): void
  settings(settings: ProjectedSettings): void
  notes(notes: ProjectedNotes): void
  memo(memo: ProjectedMemo): void
}

/** The deck's head, before its first page, or one page: projected on its own. */
export interface ProjectPart {
  /** The page, as the Koma AST reads it; the head has none. */
  page?: AstPage
  each(visit: ProjectVisitor): void
}

/** What the semantic projection reads from a concrete syntax tree. */
export interface ProjectScan {
  openFence: string | null
  /** The deck's settings block, when it is whole (LANG-002). */
  documentSettings: YamlSource | undefined
  preamble: ProjectPart
  pages: readonly ProjectPart[]
}

/** The deck head and each page, as the projection reads them from the authored tree. */
export function astProjectScan(source: string, tree: AstDocument): ProjectScan {
  const first = tree.children.findIndex((node) => node.type === 'page')
  const head = first < 0 ? tree.children : tree.children.slice(0, first)
  const pages: ProjectPart[] = []
  for (const node of first < 0 ? [] : tree.children.slice(first)) {
    // The tree groups everything after the first page into pages (`groupPages`).
    if (node.type !== 'page') throw Error('Koma AST content outside a page')
    pages.push({ page: node, each: (visit) => walkPart(source, node.children, visit) })
  }
  let documentSettings: YamlSource | undefined
  for (const node of head)
    if (node.type === 'settings' && node.scope === 'document') {
      documentSettings = settingsSource(node)
      if (documentSettings) break
    }
  return {
    openFence: tree.data.openFence,
    documentSettings,
    preamble: { each: (visit) => walkPart(source, head, visit) },
    pages,
  }
}

/** An element's authored source range, from the line that opens it, when it is whole. */
function elementSource(source: string, element: AstElement): Source | undefined {
  const line = element.data.line
  if (line.kind !== 'one' && line.kind !== 'open') return undefined
  const from = element.position.start.offset
  const head = { from: from + 1, to: from + 1 + line.tag.end }
  if (line.kind === 'one')
    return {
      form: 'one',
      content: line.content.to > line.content.from,
      colon: line.tag.colon,
      from,
      to: line.to,
      head,
      body: { ...line.content },
    }
  if (!element.opening || !element.closing) return undefined
  const start = line.content?.from ?? Math.min(source.length, element.opening.end.offset + 1)
  const { position, inline, bracket } = element.closing
  const end = inline ? bracket : position.start.offset - 1
  return {
    form: 'open',
    from,
    to: position.end.offset,
    head,
    body: { from: start, to: Math.max(start, end) },
  }
}

function settingsSource(node: AstSettings): YamlSource | undefined {
  const open = node.children[0]?.data.line
  const close = node.children.at(-1)?.data.line
  if (
    open?.kind !== 'front' ||
    open.edge !== 'open' ||
    close?.kind !== 'front' ||
    close.edge !== 'close' ||
    open.of !== close.of
  )
    return undefined
  return {
    of: open.of,
    firstIndex: open.index + 1,
    lastIndex: close.index - 1,
    bodyFrom: node.body.start.offset,
    bodyTo: node.body.end.offset,
  }
}

/**
 * Each authored node of a part in source order: a line with the block element that encloses it,
 * the tree's text for it and the element it opens; a whole settings block; presenter notes.
 * The parser closes every block it opens on the page it opens it, or throws, so an enclosing
 * element is always in the line's own part.
 */
function walkPart(source: string, nodes: readonly AstChild[], visitor: ProjectVisitor) {
  const take = (
    line: Line,
    enclosing: number | undefined,
    written?: AstSourceLine | AstRaw,
    element?: AstElement,
  ) =>
    visitor.line({
      line,
      enclosing,
      written,
      element: element && elementSource(source, element),
    })
  const visit = (nodes: readonly AstChild[], parent?: number) => {
    for (const node of nodes) {
      switch (node.type) {
        case 'settings': {
          const settings = settingsSource(node)
          const open = node.children[0]
          const close = node.children.at(-1)
          if (!settings || !open || !close || open === close) {
            visit(node.children, parent)
            break
          }
          take(open.data.line, parent, open)
          visitor.settings({
            source: settings,
            lines: node.children.slice(1, -1).map((line) => line.data.line),
          })
          take(close.data.line, parent, close)
          break
        }
        case 'notes': {
          const open = node.children[0]
          if (!open) break
          visitor.notes({
            open: { line: open.data.line, enclosing: parent, written: open, element: undefined },
            from: node.position.start.offset,
            to: node.position.end.offset,
            body: { from: node.body.start.offset, to: node.body.end.offset },
            closed: node.closed,
            lines: node.children.length,
          })
          break
        }
        case 'memo': {
          const open = node.children[0]
          const line = open?.data.line
          if (!open || line?.kind !== 'memo' || !line.block) break
          visitor.memo({
            open: { line, enclosing: parent, written: open, element: undefined },
            from: node.position.start.offset,
            to: node.position.end.offset,
            head: { ...line.block.head },
            body: { from: node.body.start.offset, to: node.body.end.offset },
            closed: node.closed,
            lines: node.children.length,
          })
          break
        }
        case 'sourceLine':
          take(node.data.line, parent, node)
          break
        case 'element': {
          take(node.data.line, parent, undefined, node)
          if (!node.data.close) break
          const index = node.data.line.index
          visit(node.children, index)
          take(node.data.close, index, closingText(node))
          break
        }
        // Tags and raw payload belong to the element line already collected; pages are parts.
        default:
          break
      }
    }
  }
  visit(nodes)
}

/** The raw text the tree keeps on a block's closing line before its bracket, if any. */
function closingText(element: AstElement): AstRaw | undefined {
  const close = element.data.close
  const last = element.children.at(-1)
  return close?.kind === 'close' &&
    !close.closesAttributeLine &&
    last?.type === 'raw' &&
    last.position.start.offset === element.closing?.position.start.offset
    ? last
    : undefined
}
