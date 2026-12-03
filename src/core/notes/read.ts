/**
 * Markdown content, without document boundaries or layout directives. Speaker notes use the
 * same text lowering as other Markdown, but never become another slide deck (PRS-002).
 */
import type { Tree } from '@lezer/common'
import { GFM, parser } from '@lezer/markdown'
import type { Node } from '../lang/tree'
import { noteDirectionSyntax } from './directions'
import { footnoteSyntax } from './footnote'
import { lowerBlock } from './lower-block'
import { mathSyntax } from './math'
import { singleColumnTables } from './table'

const contentParser = parser.configure([GFM, singleColumnTables, mathSyntax, footnoteSyntax])
const noteParser = contentParser.configure(noteDirectionSyntax)

export interface MarkdownContent {
  text: string
  tree: Tree
  blocks: Node[]
}

/** Parse a body once, sharing its concrete tree and lowered blocks with local previews. */
export function parseMarkdownContent(text: string, notes = false): MarkdownContent {
  const tree = (notes ? noteParser : contentParser).parse(text)
  const blocks: Node[] = []
  for (let child = tree.topNode.firstChild; child; child = child.nextSibling)
    blocks.push(lowerBlock(child, text))
  return { text, tree, blocks }
}

/** A notes body's concrete tree, for colouring it as it is read (LANG-018). */
export const noteTree = (text: string): Tree => noteParser.parse(text)

/** Read text blocks only; page, slot and master syntax has no special meaning here. */
export const readMarkdownContent = (text: string): Node[] => parseMarkdownContent(text).blocks
