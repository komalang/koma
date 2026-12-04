/** Optional edge pipes for one-column Markdown tables (TBL-006). */
import type {
  BlockContext,
  Element,
  LeafBlock,
  LeafBlockParser,
  Line,
  MarkdownConfig,
} from '@lezer/markdown'
import { rowCells, rowParts, rowPipes } from '../lang/semantics/tables/table-row'

function header(text: string): boolean {
  return rowPipes(text).length > 0 && rowCells(text).length === 1
}

function delimiter(text: string): boolean {
  const cells = rowCells(text)
  return cells.length === 1 && /^:?-+:?$/.test(cells[0]?.text.trim() ?? '')
}

/** All positions are in the actual input; no virtual pipes or rewritten lines. */
function row(cx: BlockContext, text: string, from: number): Element[] {
  const children = rowPipes(text).map((at) => cx.elt('TableDelimiter', from + at, from + at + 1))
  for (const cell of rowParts(text).cells) {
    const value = cell.text.trim()
    if (!value) continue
    const start = from + cell.at + cell.text.indexOf(value)
    children.push(
      cx.elt('TableCell', start, start + value.length, cx.parser.parseInline(value, start)),
    )
  }
  return children.sort((a, b) => a.from - b.from)
}

class SingleColumnTable implements LeafBlockParser {
  private rows: Element[] | false | undefined

  nextLine(cx: BlockContext, line: Line, leaf: LeafBlock): boolean {
    const text = line.text.slice(line.pos)
    const start = cx.lineStart + line.pos
    if (this.rows === undefined) {
      this.rows = false
      if (!delimiter(text)) return false
      this.rows = [
        cx.elt(
          'TableHeader',
          leaf.start,
          leaf.start + leaf.content.length,
          row(cx, leaf.content, leaf.start),
        ),
        cx.elt('TableDelimiter', start, cx.lineStart + line.text.length),
      ]
      // The public leaf protocol runs every competing parser on this same line.
      // Once a table is established, a bare --- must not finish it as Setext.
      leaf.parsers.splice(leaf.parsers.indexOf(this) + 1)
    } else if (this.rows) {
      this.rows.push(
        cx.elt('TableRow', start, cx.lineStart + line.text.length, row(cx, text, start)),
      )
    }
    return false
  }

  finish(cx: BlockContext, leaf: LeafBlock): boolean {
    if (!this.rows) return false
    cx.addLeafElement(
      leaf,
      cx.elt('Table', leaf.start, leaf.start + leaf.content.length, this.rows),
    )
    return true
  }
}

/** Reuse GFM's public node definitions and leave multi-column recognition unchanged. */
export const singleColumnTables: MarkdownConfig = {
  parseBlock: [
    {
      name: 'SingleColumnTable',
      before: 'Table',
      leaf: (_, leaf) => (header(leaf.content) ? new SingleColumnTable() : null),
      endLeaf(cx, line, leaf) {
        if (leaf.parsers.some((parser) => parser instanceof SingleColumnTable)) return false
        // Lookahead only: composite markers are still parsed by Lezer on the real line.
        return (
          header(line.text.slice(line.basePos)) && delimiter(cx.peekLine().replace(/^[>\s]*/, ''))
        )
      },
    },
  ],
}
