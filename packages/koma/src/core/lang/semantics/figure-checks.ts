/**
 * What is said of figures and images once a page is built (LANG-034): text written in an image,
 * which has no body (`image-body`, with the fix that wraps it in a figure as its caption), an
 * element a figure does not show (`figure-child-unsupported`), kept and not drawn, and a caption
 * written on both sides of what the figure shows (`figure-caption-split`), held with its figure;
 * one that starts on the figure's opening line has no fix and says so (detail `opening-line`).
 */
import type { Finding } from '../core'
import { ATTRIBUTE_ASSIGNMENT, formatTagToken, readTag } from '../parser/tag'
import { isValueList, readValueList } from '../parser/value-kinds'
import { isElement, type Node, type Source, text, walk } from '../tree'

/** A change to the text, as a finding's fix is. */
type TextChange = NonNullable<Finding['fix']>

/** The attributes of a figure's picture, which an `[image]` holds (LANG-034). */
const PICTURE: ReadonlySet<string> = new Set(['src', 'alt', 'crop'])
/** What a figure shows: the elements it may hold besides its caption (LANG-034). */
const SHOWN: ReadonlySet<string> = new Set(['image', 'chart', 'diagram', 'math', 'code'])

const lineStart = (src: string, at: number) =>
  Math.max(src.lastIndexOf('\n', at - 1), src.lastIndexOf('\r', at - 1)) + 1

/** The line break written after the line holding `at`, or the text's most common one. */
function eolAfter(src: string, at: number): string {
  const end = src.slice(at).search(/\r\n|\r|\n/)
  if (end >= 0) {
    const from = at + end
    return src.startsWith('\r\n', from) ? '\r\n' : (src[from] ?? '\n')
  }
  return src.includes('\r\n') ? '\r\n' : src.includes('\r') && !src.includes('\n') ? '\r' : '\n'
}

/** Whether an element's body holds text other than blank lines and comments. */
export function bodyWritten(src: string, source: Source): boolean {
  return src
    .slice(source.body.from, source.body.to)
    .split(/\r\n|\r|\n/)
    .some((line) => line.trim() !== '' && !line.trim().startsWith(';'))
}

/**
 * The tag words of an element apart from its name, split into those of its picture and the rest,
 * as written; undefined when the tag cannot be rewritten safely (a list left open, a bare word).
 */
function splitTag(
  src: string,
  source: Source,
): { selector: string; picture: string[]; rest: string[] } | undefined {
  const tag = readTag(src.slice(source.head.from, source.head.to), false)
  if (!tag || tag.bareWords.length) return undefined
  const [first, ...tokens] = tag.tokens
  if (!first) return undefined
  const picture: string[] = []
  const rest: string[] = []
  for (const token of tokens) {
    const [, key, raw] = ATTRIBUTE_ASSIGNMENT.exec(token.t) ?? []
    if (key === undefined && !/^[#.]/.test(token.t)) return undefined
    // A picture's attribute written twice is left for its author to choose (LANG-004).
    if (key !== undefined && PICTURE.has(key) && picture.some((w) => w.startsWith(`${key}=`)))
      return undefined
    // A list left open may hold what was meant as the next attributes (LANG-037).
    if (raw && isValueList(raw)) {
      const list = readValueList(raw)
      if ('problem' in list && list.problem === 'unclosed') return undefined
    }
    ;(key !== undefined && PICTURE.has(key) ? picture : rest).push(formatTagToken(token.t))
  }
  return { selector: first.t, picture, rest }
}

/**
 * What a figure holding an `[image]` is written with, made from an element's tag (LANG-034): the
 * figure's opening line, with the element's id, classes and attributes other than the picture's,
 * and the image's line, with the picture's; with the element's indent and line break.
 */
export function figureLines(
  src: string,
  source: Source,
): { head: string; image: string; indent: string; inner: string; eol: string } | undefined {
  const words = splitTag(src, source)
  if (!words) return undefined
  const start = lineStart(src, source.from)
  // A BOM before the element is no indent (JavaScript's \s takes it for a space).
  const indent = src.slice(start, source.from).replace(/^\ufeff/, '')
  if (/[^ \t]/.test(indent)) return undefined
  // The figure keeps its id and classes, written after its name.
  const selector = words.selector.replace(/^[^#.]*/, 'figure')
  return {
    head: `[${[selector, ...words.rest].join(' ')}:`,
    image: `[${['image', ...words.picture].join(' ')}:]`,
    indent,
    inner: `${indent}  `,
    eol: eolAfter(src, source.from),
  }
}

/** What follows an element on its line, spaces kept, up to and with the line's end. */
export function lineEndAfter(src: string, end: number): string {
  return /^[ \t]*(?:\r\n|\r|\n)/.exec(src.slice(end))?.[0] ?? ''
}

/** Where a one-line element ends, before the line break after it. */
export function oneLineEnd(src: string, source: Source): number {
  let to = source.to
  while (to > source.from && /[\r\n \t]/.test(src[to - 1] ?? '')) to--
  return to
}

/**
 * The change that writes an element as a figure holding an `[image]` with its picture's
 * attributes, its other attributes kept on the figure, and its body as the caption (LANG-034).
 */
export function figureWithImage(src: string, source: Source): TextChange | undefined {
  const lines = figureLines(src, source)
  if (!lines) return undefined
  const { head, image, indent, inner, eol } = lines
  if (source.form === 'one') {
    // The caption as written, only the space after the tag's `:` taken.
    const caption = src.slice(source.body.from, source.body.to).replace(/^[ \t]+/, '')
    const body = caption.trim() ? `${eol}${inner}${caption}` : ''
    // Written again whole with its line's end, as one element replaced by another.
    const end = oneLineEnd(src, source)
    const after = lineEndAfter(src, end)
    return {
      from: source.from,
      to: end + after.length,
      insert: `${head}${eol}${inner}${image}${body}${eol}${indent}]${after}`,
    }
  }
  const colon = src.indexOf(':', source.head.to)
  if (colon < 0 || colon >= source.body.to) return undefined
  const lineEnd = src.slice(colon + 1).search(/\r\n|\r|\n|$/)
  const sameLine = src.slice(colon + 1, colon + 1 + lineEnd).trim()
  const headTo = sameLine ? colon + 1 + src.slice(colon + 1).search(/\S/) : colon + 1
  // The whole element is written again, its body as it was, as one element replaced by another.
  const end = oneLineEnd(src, source)
  const after = lineEndAfter(src, end)
  return {
    from: source.from,
    to: end + after.length,
    insert: `${head}${eol}${inner}${image}${sameLine ? `${eol}${inner}` : ''}${src.slice(headTo, end + after.length)}`,
  }
}

export function checkFigures(root: Node, src: string, findings: Finding[]) {
  const held = new Set<Node>()
  walk(root, (n) => {
    if (!isElement(n) || !n.src || n.line === undefined) return
    if (text(n, 'name') !== 'figure') return
    const range = { from: n.src.head.from, to: n.src.head.to }
    ignoredAttributes(src, n, findings)
    // An image's body is kept and not drawn; the fix makes it the caption of a figure.
    if (n.writtenAs === 'image' && bodyWritten(src, n.src)) {
      const fix = withStart(src, figureWithImage(src, n.src))
      findings.push({
        level: 'error',
        code: 'image-body',
        line: n.line,
        range,
        ...(fix ? { fix } : {}),
      })
    }
    if (n.picture && bodyWritten(src, n.picture)) {
      const line =
        n.line + (src.slice(n.src.from, n.picture.from).match(/\r\n|\r|\n/g)?.length ?? 0)
      findings.push({
        level: 'error',
        code: 'image-body',
        line,
        range: { from: n.picture.head.from, to: n.picture.head.to },
      })
    }
    // A caption is one run of text, before or after what the figure shows, never on both sides
    // (LANG-034): a figure whose caption is split is held whole, its source kept, and not drawn.
    // A caption begun on the opening line has no fix: where its first words go is the author's
    // choice, so the finding says where it starts and the screen shows how to move it.
    if (n.writtenAs !== 'image' && captionSplit(n)) {
      const fix = joinedCaption(src, n)
      findings.push({
        level: 'error',
        code: 'figure-caption-split',
        line: n.line,
        range,
        ...(fix ? { fix } : captionOnOpeningLine(src, n) ? { detail: 'opening-line' } : {}),
      })
      held.add(n)
      return false
    }
    // An element a figure does not show is kept in the source and not drawn (LANG-034).
    n.children = n.children.filter((child) => {
      if (!isElement(child) || !child.src || child.writtenAs === 'image') return true
      const name = text(child, 'name') ?? 'box'
      if (SHOWN.has(name)) return true
      findings.push({
        level: 'error',
        code: 'figure-child-unsupported',
        ...(child.line === undefined ? {} : { line: child.line }),
        detail: name,
        range: { from: child.src.head.from, to: child.src.head.to },
      })
      return false
    })
    return undefined
  })
  if (held.size)
    walk(root, (n) => {
      n.children = n.children.filter((child) => typeof child === 'string' || !held.has(child))
      return undefined
    })
}

/** Where what a figure shows is written: its picture and its element children (LANG-034). */
function shownRanges(n: Node): { from: number; to: number }[] {
  return [
    ...(n.picture ? [n.picture] : []),
    ...n.children.flatMap((child) => (isElement(child) && child.src ? [child.src] : [])),
  ]
}

/** Where a figure's caption text is written: its text blocks, in source order (LANG-034). */
const captionRanges = (n: Node) =>
  n.children.flatMap((child) =>
    typeof child !== 'string' && !isElement(child) && child.at ? [child.at] : [],
  )

/**
 * Whether a figure's caption is split (LANG-034): written text, its blocks in source order, lies
 * both before and after one of the elements it holds, so the caption is not one run of source.
 */
function captionSplit(n: Node): boolean {
  const captions = captionRanges(n)
  const first = captions[0]
  const last = captions.at(-1)
  if (!first || !last) return false
  return shownRanges(n).some((at) => first.from < at.from && last.to > at.to)
}

/** Whether a figure's caption starts on its opening line, after `[figure:` (LANG-034). */
function captionOnOpeningLine(src: string, n: Node): boolean {
  const first = captionRanges(n)[0]
  return !!n.src && !!first && !/[\r\n]/.test(src.slice(n.src.head.to, first.from))
}

/**
 * The change that writes a split caption as one run after what the figure shows (LANG-034): the
 * elements in the order written, then the caption's lines, a blank line between the runs an
 * element parted. Undefined unless the figure's body stands on lines of its own.
 */
function joinedCaption(src: string, n: Node): TextChange | undefined {
  const shell = n.src
  if (!shell || shell.form !== 'open') return undefined
  // The body starts on the line after the tag, and its last line ends before the closing `]`.
  const opening = /^(?:\r\n|\r|\n)/.exec(src.slice(shell.body.from))?.[0] ?? ''
  const from = shell.body.from + opening.length
  const to = shell.body.to + (/^(?:\r\n|\r|\n)/.exec(src.slice(shell.body.to))?.[0].length ?? 0)
  if (from >= to || !/[\r\n]/.test(src[from - 1] ?? '')) return undefined
  const body = src.slice(from, to)
  const lines = body.match(/[^\r\n]*(?:\r\n|\r|\n)/g) ?? []
  if (lines.join('') !== body) return undefined
  const shown = shownRanges(n)
  const eol = /\r\n|\r|\n/.exec(body)?.[0] ?? '\n'
  const elements: string[] = []
  const runs: string[][] = [[]]
  let at = from
  for (const line of lines) {
    const end = at + line.length
    if (shown.some((range) => range.from < end && range.to > at)) {
      elements.push(line)
      if (runs.at(-1)?.length) runs.push([])
    } else runs.at(-1)?.push(line)
    at = end
  }
  const blank = (line: string) => line.trim() === ''
  const trimmed = runs
    .map((run) => {
      const start = run.findIndex((line) => !blank(line))
      const stop = run.findLastIndex((line) => !blank(line))
      return start < 0 ? [] : run.slice(start, stop + 1)
    })
    .filter((run) => run.length)
  const caption = trimmed.map((run) => run.join('')).join(eol)
  return { from, to, insert: elements.join('') + caption }
}

/**
 * The change that writes a figure holding an `[image]` as that image on its own, its caption
 * taken away (LANG-034): the figure's selector (its id, which lines point at, and its classes),
 * place, size and look, then the picture's `src`, `alt` and `crop`. Undefined when the image has
 * attributes the figure ignores, which would start to count; the caller also refuses when the
 * body holds more than the image and the caption (comments, other elements).
 */
export function unwrappedImage(src: string, figure: Node): TextChange | undefined {
  if (!figure.src || !figure.picture) return undefined
  const outer = splitTag(src, figure.src)
  const inner = splitTag(src, figure.picture)
  if (!outer || !inner || outer.picture.length) return undefined
  if (inner.rest.length || /[#.]/.test(inner.selector)) return undefined
  const words = [outer.selector.replace(/^[^#.]*/, 'image'), ...outer.rest, ...inner.picture]
  return { from: figure.src.from, to: oneLineEnd(src, figure.src), insert: `[${words.join(' ')}:]` }
}

/**
 * The attributes a figure does not use (LANG-034): `src`, `alt` and `crop` on a figure that holds
 * an `[image]`, whose own are used, and an inner `[image]`'s id, classes, place, size, look and
 * steps, which the figure's decide. Each is kept and said (`figure-attribute-ignored`).
 */
function ignoredAttributes(src: string, n: Node, findings: Finding[]) {
  const { picture, src: shell, line: start } = n
  if (!picture || !shell || start === undefined) return
  const say = (source: Source, token: { t: string; at: number }, key: string) => {
    const from = source.head.from + token.at
    const line = start + (src.slice(shell.from, from).match(/\r\n|\r|\n/g)?.length ?? 0)
    findings.push({
      level: 'warning',
      code: 'figure-attribute-ignored',
      line,
      detail: key,
      range: { from, to: from + token.t.length },
    })
  }
  const outer = readTag(src.slice(shell.head.from, shell.head.to), false)
  for (const token of outer?.tokens.slice(1) ?? []) {
    const key = ATTRIBUTE_ASSIGNMENT.exec(token.t)?.[1]
    if (key && PICTURE.has(key)) say(shell, token, key)
  }
  const inner = readTag(src.slice(picture.head.from, picture.head.to), false)
  const [first, ...rest] = inner?.tokens ?? []
  if (first && /[#.]/.test(first.t)) say(picture, first, first.t.includes('#') ? 'id' : 'class')
  for (const token of rest) {
    const key =
      ATTRIBUTE_ASSIGNMENT.exec(token.t)?.[1] ??
      (token.t.startsWith('#') ? 'id' : token.t.startsWith('.') ? 'class' : undefined)
    if (key && !PICTURE.has(key)) say(picture, token, key)
  }
}

/**
 * Where a caption line typed in the app needs a backslash to stay caption text (LANG-034): before
 * a leading `[` that would open an element (named `[image src="a.svg":]`, selector-only `[#id: …]`
 * or `[.class: …]`, or quoted-name `["name": …]`, LANG-004) and a leading `;` that would be a
 * comment. The offset in the line, after its indent; undefined when it needs none.
 */
export function captionEscapeAt(line: string): number | undefined {
  const indent = /^[ \t]*/.exec(line)?.[0].length ?? 0
  const rest = line.slice(indent)
  if (rest.startsWith(';')) return indent
  return /^\[(?:[\p{L}_]|[#.][\p{L}\p{N}_-]|"(?:\\.|[^"\\])*")[^\]\n]*:/u.test(rest)
    ? indent
    : undefined
}

/**
 * A change that writes an element again whole, started at its line's start when only an indent
 * comes before it, so the deck's edit check reads it as one element replaced by another.
 */
export function fromLineStart<T extends { from: number; insert: string }>(
  src: string,
  change: T,
): T {
  const start = lineStart(src, change.from)
  const indent = src.slice(start, change.from)
  if (start === change.from || /[^ \t]/.test(indent)) return change
  return { ...change, from: start, insert: indent + change.insert }
}

const withStart = (src: string, change: TextChange | undefined) =>
  change && fromLineStart(src, change)
