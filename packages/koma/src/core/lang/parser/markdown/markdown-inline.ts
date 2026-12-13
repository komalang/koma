/** A line of a box's text read into inlines: code, maths, links, spans, scripts and emphasis (LANG-011). */

import { type Attr, type Child, type Node, node, str, word } from '../../tree'
import { quoted } from '../tag'
import {
  ALNUM,
  closeMath,
  FOOTNOTE_REF,
  type InlineSpan,
  KOMA_UNDERSCORES,
  type Underscores,
  URL_TAIL,
} from './markdown-marks'
import { inlineStyles } from './markdown-opaque'

/**
 * Where a table cell's line breaks are (TBL-006): only the exact editor-generated `<br>` token,
 * outside opaque HTML, code and math.
 */
export const cellBreaks = (text: string): number[] => breaksIn(text, inlineStyles(text).opaque)

const breaksIn = (text: string, opaque: readonly { from: number; to: number }[]) =>
  opaque.filter((range) => text.slice(range.from, range.to) === '<br>').map((range) => range.from)

/**
 * Reads a line of text into inlines. Given `spans`, it also records where code, math, emphasis,
 * links and their marks are, offset by `base`, so what is coloured as one is what is read as one
 * (LANG-018).
 */
export function parseInline(
  text: string,
  spans?: InlineSpan[],
  base = 0,
  protectedRanges: readonly { from: number; to: number }[] = [],
  withPositions = false,
  tableCell = false,
  underscores: Underscores = KOMA_UNDERSCORES,
): Child[] {
  const out: Child[] = []
  const scanned = inlineStyles(text)
  const mayHaveSpan = text.includes(']{')
  const breaks = tableCell ? new Set(breaksIn(text, scanned.opaque)) : undefined
  // The caller's ranges are already sorted and disjoint. Only inherit those intersecting this
  // recursive slice; copying the whole document for every adjacent style would be quadratic.
  let first = 0,
    last = protectedRanges.length
  while (first < last) {
    const middle = (first + last) >>> 1
    if ((protectedRanges[middle]?.to ?? Number.POSITIVE_INFINITY) <= base) first = middle + 1
    else last = middle
  }
  const relevant = []
  while (first < protectedRanges.length) {
    const range = protectedRanges[first++]
    if (!range || range.from >= base + text.length) break
    relevant.push(range)
  }
  const ranges = [
    ...relevant,
    ...scanned.opaque.map(({ from, to }) => ({ from: from + base, to: to + base })),
  ].sort((a, b) => a.from - b.from)
  const protectedText: { from: number; to: number }[] = []
  for (const range of ranges) {
    const last = protectedText.at(-1)
    if (last && range.from <= last.to) last.to = Math.max(last.to, range.to)
    else protectedText.push({ ...range })
  }
  let buf = ''
  const push = (n: Node) => {
    if (buf) out.push(buf)
    buf = ''
    out.push(n)
  }
  let i = 0
  let footnoteEnd = -1
  let highlightEnd = -1
  while (i < text.length) {
    const c = text[i] ?? ''
    const rest = text.slice(i)
    if (c === '\\' && /[\\`*_~$[\]<>#!|{}()+/=^;-]/.test(text[i + 1] ?? '')) {
      spans?.push({ kind: 'mark', from: base + i, to: base + i + 2 })
      buf += text[i + 1]
      i += 2
      continue
    }
    if (breaks?.has(i)) {
      push(node('br'))
      i += 4
      continue
    }
    if (c === '`') {
      const j = text.indexOf('`', i + 1)
      if (j > i + 1) {
        spans?.push(
          { kind: 'code', from: base + i, to: base + j + 1 },
          { kind: 'mark', from: base + i, to: base + i + 1 },
          { kind: 'mark', from: base + j, to: base + j + 1 },
        )
        push(node('code', [], [text.slice(i + 1, j)]))
        i = j + 1
        continue
      }
    }
    if (c === '$') {
      const j = closeMath(text, i)
      if (j > 0) {
        spans?.push({ kind: 'math', from: base + i, to: base + j + 1 })
        const math = node('math', [], [text.slice(i + 1, j)])
        if (withPositions)
          math.at = { from: base + i, to: base + j + 1, body: { from: base + i + 1, to: base + j } }
        push(math)
        i = j + 1
        continue
      }
    }
    // A footnote's mark, `[^label]` (LANG-024): kept as written where no note has that label.
    const mark = c === '[' ? FOOTNOTE_REF.exec(rest) : null
    if (mark?.[1]) {
      spans?.push({ kind: 'footnote', from: base + i, to: base + i + mark[0].length })
      push(node('fnref', [['label', word(mark[1])]]))
      i += mark[0].length
      footnoteEnd = i
      continue
    }
    // Attributes and scripts are read before ordinary links (LANG-011).
    const labelled =
      c === '[' && mayHaveSpan && (text[i - 1] !== ']' || i === footnoteEnd) && text[i - 1] !== '!'
        ? bracketedSpan(text, i, spans, base, protectedText, withPositions, tableCell, underscores)
        : (c === '^' || c === '_') && text[i + 1] === '{'
          ? scriptSpan(text, i, spans, base, protectedText, withPositions, tableCell, underscores)
          : null
    if (labelled) {
      push(labelled.node)
      i = labelled.end
      continue
    }
    const link = linkAt(
      c,
      rest,
      text[i - 1] ?? '',
      spans,
      base + i,
      protectedText,
      withPositions,
      tableCell,
      underscores,
    )
    if (link) {
      push(link.node)
      i += link.length
      continue
    }
    if (c === '*' || c === '_' || ((c === '~' || c === '=') && text[i + 1] === c)) {
      const r = emphasis(
        text,
        i,
        spans,
        base,
        protectedText,
        withPositions,
        tableCell,
        underscores,
        i === highlightEnd,
      )
      if (r) {
        push(r.node)
        if (r.node.head === 'mark') highlightEnd = r.end
        i = r.end
        continue
      }
    }
    buf += c
    i++
  }
  if (buf) out.push(buf)
  return out
}

/** A link starting at this character: `<url>`, `[text](url)`, or a bare `http(s)://` URL. */
function linkAt(
  c: string,
  rest: string,
  prev: string,
  spans: InlineSpan[] | undefined,
  base: number,
  protectedRanges: readonly { from: number; to: number }[],
  withPositions: boolean,
  tableCell = false,
  underscores: Underscores = KOMA_UNDERSCORES,
): { node: Node; length: number } | null {
  const angle = c === '<' ? /^<(https?:\/\/[^>\s]+)>/.exec(rest) : null
  if (angle) {
    const end = base + angle[0].length
    spans?.push(
      { kind: 'mark', from: base, to: base + 1 },
      { kind: 'url', from: base + 1, to: end - 1 },
      { kind: 'mark', from: end - 1, to: end },
    )
    return {
      node: node('link', [['href', str(angle[1] ?? '')]], [angle[1] ?? '']),
      length: angle[0].length,
    }
  }
  const md = c === '[' ? /^\[([^\][]+)\]\(([^)\s]+)\)/.exec(rest) : null
  if (!md && c === '[' && rest.includes(']{') && rest.includes('](')) {
    const close = bracketLabelEnd(rest, 1)
    const destination = close < 0 ? null : /^\(([^)\s]+)\)/.exec(rest.slice(close + 1))
    if (destination) {
      const label = rest.slice(1, close)
      const value = rest.slice(0, close + 1 + destination[0].length)
      return markdownLink(label, destination[1] ?? '', value.length)
    }
  }
  if (md) return markdownLink(md[1] ?? '', md[2] ?? '', md[0].length)

  function markdownLink(label: string, href: string, length: number) {
    const close = base + 1 + label.length
    spans?.push(
      { kind: 'link', from: base + 1, to: close },
      { kind: 'mark', from: base, to: base + 1 },
      { kind: 'mark', from: close, to: close + 2 },
      { kind: 'url', from: close + 2, to: base + length - 1 },
      { kind: 'mark', from: base + length - 1, to: base + length },
    )
    const linked = node(
      'link',
      [['href', str(href)]],
      parseInline(label, spans, base + 1, protectedRanges, withPositions, tableCell, underscores),
    )
    if (withPositions)
      linked.at = { from: base, to: base + length, body: { from: base + 1, to: close } }
    return {
      node: linked,
      length,
    }
  }
  const bare = c === 'h' && !ALNUM.test(prev) ? URL_TAIL.exec(rest) : null
  if (bare) spans?.push({ kind: 'url', from: base, to: base + bare[0].length })
  if (bare)
    return { node: node('link', [['href', str(bare[0])]], [bare[0]]), length: bare[0].length }
  return null
}

/** A span's closing label bracket, keeping nested Markdown and opaque code/math intact. */
function bracketLabelEnd(text: string, from: number): number {
  let depth = 1
  for (let at = from; at < text.length; at++) {
    const c = text[at]
    if (c === '\r' || c === '\n') return -1
    if (c === '\\') {
      at++
      continue
    }
    if (c === '`') {
      const close = text.indexOf('`', at + 1)
      if (close > at + 1) at = close
      continue
    }
    if (c === '$') {
      const close = closeMath(text, at)
      if (close > at) at = close
      continue
    }
    if (c === '[') depth++
    if (c === ']') {
      if (--depth === 0) return at
      if (text[at + 1] === '{') {
        const end = spanAttributesEnd(text, at + 2)
        if (end !== undefined) at = end
      }
    }
  }
  return -1
}

const SPAN_ATTRIBUTE = /(?:\.[\p{L}\p{N}_-]+|style=("(?:\\[^\r\n]|[^"\\\r\n])*"))(?=[ \t}])/uy

/** Ignore closing brackets inside recognized attribute values of a nested span. */
function spanAttributesEnd(text: string, from: number): number | undefined {
  let end = from
  let found = false
  for (;;) {
    while (text[end] === ' ' || text[end] === '\t') end++
    if (text[end] === '}') return found ? end : undefined
    SPAN_ATTRIBUTE.lastIndex = end
    if (!SPAN_ATTRIBUTE.exec(text)) return undefined
    end = SPAN_ATTRIBUTE.lastIndex
    found = true
  }
}

/** Read a single-line Pandoc-shaped span with Koma's supported attributes (LANG-011). */
function bracketedSpan(
  text: string,
  i: number,
  spans: InlineSpan[] | undefined,
  base: number,
  protectedRanges: readonly { from: number; to: number }[],
  withPositions: boolean,
  tableCell: boolean,
  underscores: Underscores = KOMA_UNDERSCORES,
): { node: Node; end: number } | null {
  const label = bracketLabelEnd(text, i + 1)
  if (label < 0 || text[label + 1] !== '{' || !text.slice(i + 1, label).trim()) return null
  const classes: string[] = []
  const roles: InlineSpan[] = []
  let style: string | undefined
  let end = label + 2
  for (;;) {
    while (text[end] === ' ' || text[end] === '\t') end++
    if (text[end] === '}') break
    SPAN_ATTRIBUTE.lastIndex = end
    const match = SPAN_ATTRIBUTE.exec(text)
    if (!match) return null
    const after = SPAN_ATTRIBUTE.lastIndex
    if (match[0].startsWith('.')) {
      const name = match[0] === '.tag' ? 'chip' : match[0].slice(1)
      if (name !== 'chip' || !classes.includes(name)) classes.push(name)
      if (spans) roles.push({ kind: 'class', from: base + end, to: base + after })
    } else {
      if (style !== undefined) return null
      style = quoted(match[1] ?? '')
      if (style === undefined) return null
      if (spans)
        roles.push(
          { kind: 'attr-name', from: base + end, to: base + end + 5 },
          { kind: 'separator', from: base + end + 5, to: base + end + 6 },
          { kind: 'attr-string', from: base + end + 6, to: base + after },
        )
    }
    end = after
  }
  if (!classes.length && style === undefined) return null
  end++
  const from = base + i
  const to = base + end
  if (protectedRanges.some((range) => range.from < to && range.to > from)) return null
  spans?.push(
    { kind: 'span', from, to },
    { kind: 'mark', from, to: from + 1 },
    { kind: 'mark', from: base + label, to: base + label + 2 },
    ...roles,
    { kind: 'mark', from: to - 1, to },
  )
  const attrs: Attr[] = []
  if (classes.length) attrs.push(['class', str(classes.join(' '))])
  if (style !== undefined) attrs.push(['style', str(style)])
  const result = node(
    'span',
    attrs,
    parseInline(
      text.slice(i + 1, label),
      spans,
      from + 1,
      protectedRanges,
      withPositions,
      tableCell,
      underscores,
    ),
  )
  if (withPositions) result.at = { from, to, body: { from: from + 1, to: base + label } }
  return { node: result, end }
}

/** Find the matching brace of a script, outside the script's code and math. */
function scriptBodyEnd(text: string, from: number): number {
  let depth = 1
  for (let at = from; at < text.length; at++) {
    const character = text[at] ?? ''
    if (character === '\n') return -1
    if (character === '\\') {
      at++
      continue
    }
    if (character === '`') {
      const close = text.indexOf('`', at + 1)
      if (close > at + 1) {
        at = close
        continue
      }
    }
    if (character === '$') {
      const close = closeMath(text, at)
      if (close > at) {
        at = close
        continue
      }
    }
    if (character === '[' && text.includes(']{', at)) {
      const span = bracketedSpan(text, at, undefined, 0, [], false, false)
      if (span) {
        at = span.end - 1
        continue
      }
    }
    if (character === '{') depth++
    if (character === '}' && --depth === 0) return at
  }
  return -1
}

function scriptSpan(
  text: string,
  i: number,
  spans: InlineSpan[] | undefined,
  base: number,
  protectedRanges: readonly { from: number; to: number }[],
  withPositions: boolean,
  tableCell: boolean,
  underscores: Underscores,
): { node: Node; end: number } | null {
  const body = i + 2
  const close = scriptBodyEnd(text, body)
  if (close < 0 || !text.slice(body, close).trim()) return null
  const from = base + i
  const to = base + close + 1
  if (protectedRanges.some((range) => range.from < to && range.to > from)) return null
  spans?.push(
    { kind: 'span', from, to },
    { kind: 'mark', from, to: from + 2 },
    { kind: 'mark', from: to - 1, to },
  )
  const result = node(
    'span',
    [['class', str(text[i] === '^' ? 'sup' : 'sub')]],
    parseInline(
      text.slice(body, close),
      spans,
      base + body,
      protectedRanges,
      withPositions,
      tableCell,
      underscores,
    ),
  )
  if (withPositions) result.at = { from, to, body: { from: base + body, to: base + close } }
  return { node: result, end: close + 1 }
}

/**
 * Stars and Koma's double underscores allow adjacent letters, numbers and punctuation.
 * The legacy reader keeps intraword underscores literal.
 */
function emphasis(
  text: string,
  i: number,
  spans: InlineSpan[] | undefined,
  base: number,
  protectedRanges: readonly { from: number; to: number }[],
  withPositions: boolean,
  tableCell: boolean,
  underscores: Underscores,
  followsHighlight: boolean,
): { node: Node; end: number } | null {
  const c = text[i] ?? ''
  const mark =
    (c === '*' || c === '_') && text[i + 1] === c && text[i + 2] === c
      ? c + c + c
      : text[i + 1] === c
        ? c + c
        : c
  if (c === '~' && mark !== '~~') return null
  const highlight = c === '='
  const underline = c === '_' && underscores === 'underline'
  if (underline && mark !== '__') return null
  const prev = text[i - 1] ?? ' '
  const after = text[i + mark.length]
  const adjacent = c === '*' || underline || highlight
  const blockedBefore = !adjacent && ALNUM.test(prev)
  if (
    blockedBefore ||
    (prev === c && !(highlight && followsHighlight)) ||
    !after ||
    /\s/.test(after) ||
    after === c
  )
    return null
  if (highlight && protectedRanges.some(({ from, to }) => from <= base + i && base + i < to))
    return null
  const j = emphasisEnd(text, i, mark, adjacent)
  if (j < 0) return null
  const head = highlight
    ? 'mark'
    : underline
      ? 'span'
      : c === '~'
        ? 's'
        : mark.length >= 2
          ? 'strong'
          : 'em'
  const [open, close] = [base + i, base + j]
  spans?.push(
    underline
      ? { kind: 'span', from: open, to: close + mark.length }
      : {
          kind: head === 'mark' ? 'highlight' : head === 's' ? 'strike' : head,
          from: open + mark.length,
          to: close,
        },
    ...(mark.length === 3 ? [{ kind: 'em' as const, from: open + mark.length, to: close }] : []),
    { kind: 'mark', from: open, to: open + mark.length },
    { kind: 'mark', from: close, to: close + mark.length },
  )
  const children = parseInline(
    text.slice(i + mark.length, j),
    spans,
    base + i + mark.length,
    protectedRanges,
    withPositions,
    tableCell,
    underscores,
  )
  const hasCandidate = (nodes: Child[]): boolean =>
    nodes.some(
      (child) =>
        typeof child !== 'string' &&
        (child.head === 'text-style-candidate' ||
          (child.head !== 'link' && hasCandidate(child.children))),
    )
  const attrs: Attr[] = underline ? [['class', str('underline')]] : []
  const result = node(head, attrs, mark.length === 3 ? [node('em', [], children)] : children)
  if (withPositions)
    result.at = {
      from: open,
      to: close + mark.length,
      body: { from: open + mark.length, to: close },
    }
  return {
    node:
      mark.length === 3 && hasCandidate(children)
        ? node('combined-emphasis-candidate', [['mark', str(mark)]], [result])
        : result,
    end: j + mark.length,
  }
}

/** Match plain triple emphasis without consuming other inline syntax. */
function emphasisEnd(text: string, start: number, mark: string, adjacent: boolean): number {
  const c = mark[0] ?? ''
  const canClose = (at: number) => {
    let slashes = 0
    for (let i = at - 1; i >= 0 && text[i] === '\\'; i--) slashes++
    if (slashes % 2) return false
    const before = text[at - 1] ?? ''
    const next = text[at + mark.length]
    // Adjacent marked runs can be produced while a GUI selection is being joined.
    if (c === '=' && text.startsWith('====', at) && /[^=\s]/.test(text[at + 4] ?? ''))
      return !/\s/.test(before) && before !== c
    return (
      !/\s/.test(before) &&
      before !== c &&
      !(next && ((!adjacent && ALNUM.test(next)) || next === c))
    )
  }
  if (mark.length < 3) {
    for (let at = start + mark.length; at < text.length; at++) {
      const character = text[at] ?? ''
      if (character === '\\') {
        at++
        continue
      }
      if (character === '`') {
        const close = text.indexOf('`', at + 1)
        if (close > at + 1) {
          at = close
          continue
        }
      }
      if (character === '$') {
        const close = closeMath(text, at)
        if (close > at) {
          at = close
          continue
        }
      }
      if (character === '[' || character === '<' || character === 'h') {
        const link = linkAt(character, text.slice(at), text[at - 1] ?? '', undefined, 0, [], false)
        if (link) {
          at += link.length - 1
          continue
        }
      }
      if (character === '[' && (c === '=' || (c === '_' && adjacent)) && text.includes(']{', at)) {
        const span = bracketedSpan(text, at, undefined, 0, [], false, false)
        if (span) {
          at = span.end - 1
          continue
        }
      }
      if (text.startsWith(mark, at)) {
        if (canClose(at)) return at
        // An unescaped same-length opener (e.g. `**` before `**word**`) cannot close the outer
        // span; abort so an unclosed delimiter never swallows a later styled span (LANG-011).
        if (
          text[at - 1] !== c &&
          text[at + mark.length] !== c &&
          /\s/.test(text[at - 1] ?? '') &&
          text[at + mark.length] &&
          !/\s/.test(text[at + mark.length] ?? '')
        )
          return -1
      }
    }
    return -1
  }
  let at = start + mark.length + 1
  for (;;) {
    at = text.indexOf(mark, at)
    if (at < 0) return -1
    if (mark.length === 3) {
      // Leave ambiguous nested markup to the existing inline parser. The first candidate
      // bounds the search, avoiding repeated scans of an incomplete editor buffer.
      const body = text.slice(start + 3, at)
      if (!canClose(at) || !safeTripleBody(body)) return -1
      return at
    }
    if (canClose(at)) return at
    at++
  }
}

/** Simple text and fully paired supported inline styles can safely live inside triple emphasis. */
function safeTripleBody(body: string): boolean {
  // Only accept complete atoms. If the first triple mark was inside an unfinished atom,
  // leave it literal rather than guessing which later mark might have closed the emphasis.
  let plain = ''
  for (let at = 0; at < body.length; ) {
    const c = body[at] ?? ''
    let end = -1
    if (c === '`') {
      const close = body.indexOf('`', at + 1)
      if (close > at + 1) end = close + 1
    } else if (c === '$') {
      const close = closeMath(body, at)
      if (close > at) end = close + 1
    } else if (c === '[') {
      const footnote = FOOTNOTE_REF.exec(body.slice(at))
      const link = /^\[([^\]]+)\]\([^)\s]+\)/.exec(body.slice(at))
      const atom = footnote ?? link
      if (atom) end = at + atom[0].length
    } else if (c === '<' && body.startsWith('<http', at)) {
      const angle = /^<https?:\/\/[^>\s]+>/.exec(body.slice(at))
      if (angle) end = at + angle[0].length
    } else if (c === 'h' && body.startsWith('http', at) && !ALNUM.test(body[at - 1] ?? '')) {
      const url = URL_TAIL.exec(body.slice(at))
      if (url) end = at + url[0].length
    }
    if (end > at) {
      plain += 'x'
      at = end
      continue
    }
    if (/[\\`*_~$[\]]/.test(c)) return false
    plain += c
    at++
  }
  body = plain
  return !/[<>]/.test(body)
}
