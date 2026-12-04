/** Source colours shared by the editor and static samples (LANG-018). */
import { readText } from '../../core/lang/text'
import { type SyntaxTag, type Token, tokenize } from '../../core/lang/tokens'
import { type Node, nodes, pages } from '../../core/lang/tree'
import { type PartRole, resolvePage } from '../../core/model/koma-meaning'
import { syntaxClass } from '../code/syntax-class'
import { escapeHtml } from '../html'
import { colorStyleTokens } from '../styles/style-source'

export { syntaxClass } from '../code/syntax-class'

export interface SourceStyle {
  from: number
  to: number
  className: string
}
interface HeadingRange {
  from: number
  to: number
  role: PartRole
}
const HEADINGS = new Set<PartRole>(['title', 'label', 'subtitle'])
const CONTENT = new Set<SyntaxTag>([
  'text',
  'heading',
  'strong',
  'em',
  'strike',
  'highlight',
  'span',
  'link',
  'image',
  'url',
  'code',
  'code-block',
  'math',
])

/**
 * A page's heading prose, using its resolved roles and original spans. A containing box's
 * entire body is not a text range: it can also hold child boxes, comments or note definitions.
 * Ranges keep the input page's coordinate system: whole-file for readText, slide-local for
 * an editor's SlideContent. A cover's authors, affiliations and date are not a heading.
 */
function headingRanges(page: Node): HeadingRange[] {
  return [...resolvePage(page).parts].flatMap(([node, role]) => {
    if (!HEADINGS.has(role)) return []
    const body = node.src?.body
    if (!body) return []
    return nodes(node).flatMap((block) => {
      if ((block.head !== 'p' && block.head !== 'h') || !block.at) return []
      const from = Math.max(body.from, block.at.from)
      const to = Math.min(body.to, block.at.to)
      return to > from ? [{ from, to, role }] : []
    })
  })
}

/**
 * Lexical and semantic classes in one non-overlapping stream. No new grammar: callers may
 * supply the already-read page tree and tokens, avoiding a second parse while typing.
 * Inline classes remain on the same segment, so CSS can preserve their colour and weight.
 */
export function sourceStyles(
  src: string,
  tokens: readonly Token[] = tokenize(src),
  pageNodes: readonly Node[] = pages(readText(src).tree),
): SourceStyle[] {
  const ranges = pageNodes.flatMap(headingRanges).sort((a, b) => a.from - b.from)
  const out: SourceStyle[] = []
  let at = 0
  for (const token of colorStyleTokens(src, tokens)) {
    while (ranges[at] && (ranges[at]?.to ?? 0) <= token.from) at++
    const lexical = token.tag === 'text' ? '' : syntaxClass(token.tag)
    const add = (from: number, to: number, role?: PartRole) => {
      const className = [lexical, role ? `koma-source-${role}` : ''].filter(Boolean).join(' ')
      if (to > from && className) out.push({ from, to, className })
    }
    let from = token.from
    if (CONTENT.has(token.tag) || token.tag.startsWith('tex-')) {
      for (let k = at; k < ranges.length; k++) {
        const range = ranges[k]
        if (!range || range.from >= token.to) break
        const start = Math.max(from, range.from)
        const end = Math.min(token.to, range.to)
        add(from, start)
        add(start, end, range.role)
        from = Math.max(from, end)
      }
    }
    add(from, token.to)
  }
  return out
}

/** Original text, escaped and wrapped only by the shared source styles. */
export function highlightKoma(src: string): string {
  let out = ''
  let at = 0
  for (const style of sourceStyles(src)) {
    out += escapeHtml(src.slice(at, style.from))
    out += `<span class="${style.className}">${escapeHtml(src.slice(style.from, style.to))}</span>`
    at = style.to
  }
  return out + escapeHtml(src.slice(at))
}
