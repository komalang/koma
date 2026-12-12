/**
 * Math for @lezer/markdown: `$...$` inline and `$$...$$` blocks (FMT-011,
 * FMT-012). Nodes: InlineMath and MathBlock, each holding MathMark and
 * MathText.
 */
import type {
  BlockParser,
  Element,
  InlineContext,
  InlineParser,
  MarkdownConfig,
} from '@lezer/markdown'
import { endsMath, startsMath } from '../lang/parser/line-marks'
import { atTopLevel } from './blocks'

const DOLLAR = 36
const BACKSLASH = 92

const isSpace = (code: number) => code === 32 || code === 9 || code === 10 || code === 13
const isDigit = (code: number) => code >= 48 && code <= 57

/**
 * `$...$`, following Pandoc so that prices are not math: the opening `$` is
 * not followed by a space, and the closing one is not preceded by a space or
 * followed by a digit.
 */
const inlineMath: InlineParser = {
  name: 'InlineMath',
  parse(cx: InlineContext, next: number, pos: number): number {
    if (next !== DOLLAR) return -1
    const first = cx.char(pos + 1)
    if (first === DOLLAR || pos + 1 >= cx.end || isSpace(first)) return -1
    for (let end = pos + 1; end < cx.end; end++) {
      const code = cx.char(end)
      if (code === BACKSLASH) {
        end++
        continue
      }
      if (code !== DOLLAR) continue
      // An unescaped `$` is never valid inside `$...$`: if it cannot close the formula, abort so
      // an unclosed `$` (or currency `$5`) never swallows a later formula's closing `$` (FMT-011, FMT-012).
      if (isSpace(cx.char(end - 1)) || isDigit(cx.char(end + 1))) return -1
      return cx.addElement(
        cx.elt('InlineMath', pos, end + 1, [
          cx.elt('MathMark', pos, pos + 1),
          cx.elt('MathText', pos + 1, end),
          cx.elt('MathMark', end, end + 1),
        ]),
      )
    }
    return -1
  },
}

/** `$$ ... $$`, on one line or across several. Unclosed, it runs to the end of the slide. */
const mathBlock: BlockParser = {
  name: 'MathBlock',
  before: 'FencedCode',
  endLeaf: (_cx, line) => line.indent < 4 && startsMath(line.text.slice(line.pos)),
  parse(cx, line) {
    if (!atTopLevel(cx, line) || !startsMath(line.text.slice(line.pos))) return false
    const from = cx.lineStart + line.pos
    const openEnd = from + 2
    const rest = line.text.slice(line.pos + 2)

    const inline = rest.indexOf('$$')
    if (inline >= 0) {
      const closeFrom = openEnd + inline
      cx.addElement(
        cx.elt('MathBlock', from, closeFrom + 2, [
          cx.elt('MathMark', from, openEnd),
          cx.elt('MathText', openEnd, closeFrom),
          cx.elt('MathMark', closeFrom, closeFrom + 2),
        ]),
      )
      cx.nextLine()
      return true
    }

    const textFrom = rest.trim() === '' ? cx.lineStart + line.text.length + 1 : openEnd
    let textTo = cx.lineStart + line.text.length
    let end = textTo
    let close: Element | null = null
    while (cx.nextLine()) {
      if (endsMath(line.text)) {
        const trimmed = line.text.trimEnd()
        const closeFrom = cx.lineStart + trimmed.length - 2
        textTo = trimmed.slice(0, -2).trim() === '' ? cx.lineStart - 1 : closeFrom
        close = cx.elt('MathMark', closeFrom, closeFrom + 2)
        end = closeFrom + 2
        cx.nextLine()
        break
      }
      textTo = end = cx.lineStart + line.text.length
    }

    const children = [cx.elt('MathMark', from, openEnd)]
    if (textTo > textFrom) children.push(cx.elt('MathText', textFrom, textTo))
    if (close) children.push(close)
    cx.addElement(cx.elt('MathBlock', from, end, children))
    return true
  },
}

export const mathSyntax: MarkdownConfig = {
  defineNodes: [
    { name: 'InlineMath' },
    { name: 'MathBlock', block: true },
    { name: 'MathMark' },
    { name: 'MathText' },
  ],
  parseInline: [inlineMath],
  parseBlock: [mathBlock],
}
