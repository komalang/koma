/**
 * Footnotes for @lezer/markdown, as GFM writes them (FMT-020): `[^label]` in
 * the text marks a note, and a paragraph starting `[^label]:` defines it.
 * Nodes: FootnoteReference and FootnoteDefinition, each holding a
 * FootnoteLabel between FootnoteMarks.
 */
import type {
  BlockContext,
  Element,
  InlineContext,
  InlineParser,
  Line,
  MarkdownConfig,
} from '@lezer/markdown'
import { startsBlock } from '../lang/parser/line-marks'
import { atTopLevel } from './blocks'

/** A label: anything but blanks and brackets. */
const DEFINITION = /^\[\^([^\]\s[]+)\]:[ \t]?/

const OPEN = 91 // [
const CARET = 94 // ^
const CLOSE = 93 // ]

const footnoteReference: InlineParser = {
  name: 'FootnoteReference',
  before: 'Link',
  parse(cx: InlineContext, next: number, pos: number): number {
    if (next !== OPEN || cx.char(pos + 1) !== CARET) return -1
    let end = pos + 2
    while (end < cx.end) {
      const code = cx.char(end)
      if (code === CLOSE) break
      if (code === OPEN || code === 32 || code === 9 || code === 10) return -1
      end++
    }
    if (end === pos + 2 || end >= cx.end) return -1
    return cx.addElement(
      cx.elt('FootnoteReference', pos, end + 1, [
        cx.elt('FootnoteMark', pos, pos + 2),
        cx.elt('FootnoteLabel', pos + 2, end),
        cx.elt('FootnoteMark', end, end + 1),
      ]),
    )
  },
}

/** The definition as an element: its label, then its text parsed inline. */
function definition(cx: BlockContext, from: number, content: string): Element | undefined {
  const match = DEFINITION.exec(content)
  if (!match?.[1]) return undefined
  const label = from + 2
  const close = label + match[1].length
  return cx.elt('FootnoteDefinition', from, from + content.length, [
    cx.elt('FootnoteMark', from, from + 2),
    cx.elt('FootnoteLabel', label, close),
    cx.elt('FootnoteMark', close, close + 2),
    ...cx.parser.parseInline(content.slice(match[0].length), from + match[0].length),
  ])
}

export const footnoteSyntax: MarkdownConfig = {
  defineNodes: [
    { name: 'FootnoteDefinition', block: true },
    'FootnoteReference',
    'FootnoteLabel',
    'FootnoteMark',
  ],
  parseInline: [footnoteReference],
  parseBlock: [
    {
      name: 'FootnoteDefinition',
      before: 'LinkReference',
      // A line starting a definition ends the paragraph before it.
      endLeaf: (_cx, line) => line.indent < 4 && DEFINITION.test(line.text.slice(line.pos)),
      parse(cx: BlockContext, line: Line) {
        if (!atTopLevel(cx, line) || !DEFINITION.test(line.text.slice(line.pos))) return false
        const from = cx.lineStart + line.pos
        let content = line.text.slice(line.pos)
        // It runs on over the lines after it, up to a blank line, another definition or another block.
        while (cx.nextLine()) {
          const rest = line.text.slice(line.pos)
          if (rest.trim() === '' || DEFINITION.test(rest)) break
          if (line.indent === 0 && startsBlock(rest)) break
          content += `\n${line.text}`
        }
        const element = definition(cx, from, content)
        if (element) cx.addElement(element)
        return true
      },
    },
  ],
}
