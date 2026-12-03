/**
 * A shape (LANG-041): `[shape type=rect|ellipse radius=…]`, the outline of a rectangle or an
 * ellipse with its text in the rectangle inside it.
 */
import type { Finding } from '../../core'
import { ATTRIBUTE_ASSIGNMENT, readTag, type Tag } from '../../parser/tag'
import { attr, isElement, type Node, parseValue, text, type Value, walk } from '../../tree'

/** The kinds of shape, as SVG names its elements (LANG-041). */
export const SHAPE_TYPES = ['rect', 'ellipse'] as const
export type ShapeType = (typeof SHAPE_TYPES)[number]

/** A written value as text, or undefined when it is none. */
const valueText = (value: Value | undefined): string | undefined =>
  value && (value.type === 'word' || value.type === 'string') ? value.value : undefined

/** The kind a shape is drawn as: a rectangle unless its `type` is `ellipse` (LANG-041). */
export function shapeTypeOf(n: Node): ShapeType | undefined {
  if (text(n, 'name') !== 'shape') return undefined
  return valueText(attr(n, 'type'))?.trim() === 'ellipse' ? 'ellipse' : 'rect'
}

/** A shape's corner radius as written, when it is a length a rectangle can take (LANG-041). */
export function shapeRadiusOf(n: Node): { n: number; unit: 'px' | '%' } | undefined {
  if (shapeTypeOf(n) !== 'rect') return undefined
  const radius = attr(n, 'radius')
  if (radius?.type !== 'length' || !(radius.unit === 'px' || radius.unit === '%')) return undefined
  if (!Number.isFinite(radius.n) || radius.n < 0) return undefined
  return { n: radius.n, unit: radius.unit }
}

/** The declarations of an element's `style`, split where CSS splits them, quotes kept whole. */
function declarations(style: string): string[] {
  const parts: string[] = []
  let start = 0
  let quote = ''
  let depth = 0
  for (let i = 0; i < style.length; i++) {
    const c = style[i]
    if (quote) {
      if (c === '\\') i++
      else if (c === quote) quote = ''
    } else if (c === '"' || c === "'") quote = c
    else if (c === '(') depth++
    else if (c === ')') depth = Math.max(0, depth - 1)
    else if (c === ';' && depth === 0) {
      parts.push(style.slice(start, i))
      start = i + 1
    }
  }
  parts.push(style.slice(start))
  return parts.filter((part) => part.trim())
}

const propertyOf = (declaration: string) =>
  declaration.slice(0, declaration.indexOf(':')).trim().toLowerCase()

/** The value of `property` in a `style`, as written, the last one when written twice. */
function declarationValue(style: string, property: string): string | undefined {
  const found = declarations(style).filter((d) => d.includes(':') && propertyOf(d) === property)
  const last = found.at(-1)
  return last === undefined ? undefined : last.slice(last.indexOf(':') + 1).trim()
}

/** A `style` without `property`, the rest as written, joined with `; `. */
export function withoutDeclaration(style: string, property: string): string {
  return declarations(style)
    .filter((d) => !(d.includes(':') && propertyOf(d) === property))
    .map((d) => d.trim())
    .join('; ')
}

/**
 * The `radius` a `border-radius` is written as: one length in px (or 0) as it is, with or without
 * `!important`; a `%` as the same share; an `em` in px when the element's `style` gives its type
 * size in px. Two or more lengths, another unit or an `em` of a size not known here convert to
 * none. `style` is the element's style, as written.
 */
function radiusFrom(value: string | undefined, style?: string): string | undefined {
  if (value === undefined) return undefined
  const written = value.replace(/\s*!\s*important\s*$/iu, '').trim()
  if (/^-?0+(?:\.0+)?$/u.test(written)) return '0'
  const read = parseValue(written)
  if (read.type === 'length' && read.n >= 0 && (read.unit === 'px' || read.unit === '%'))
    return written
  const em = /^(\d+(?:\.\d+)?|\.\d+)em$/u.exec(written)
  if (!em) return undefined
  const size = style === undefined ? undefined : declarationValue(style, 'font-size')
  const type =
    size === undefined ? undefined : parseValue(size.replace(/\s*!\s*important\s*$/iu, ''))
  if (type?.type !== 'length' || type.unit !== 'px' || !(type.n > 0)) return undefined
  return `${Math.round(Number(em[1]) * type.n * 100) / 100}px`
}

/** A change to the text, as a finding's fix is. */
type TextChange = NonNullable<Finding['fix']>

interface Token {
  key: string
  raw: string
  from: number
  to: number
  /** Where the blank before it begins. */
  blank: number
}

function tokensOf(src: string, tag: Tag, headFrom: number): Token[] {
  return tag.tokens.slice(1).flatMap((tok) => {
    const m = ATTRIBUTE_ASSIGNMENT.exec(tok.t)
    if (!m) return []
    const from = headFrom + tok.at
    let blank = from
    while (blank > headFrom && /[ \t]/u.test(src[blank - 1] ?? '')) blank--
    return [{ key: m[1] ?? '', raw: m[2] ?? '', from, to: from + tok.t.length, blank }]
  })
}

/** The style token written without `property`: emptied, it is taken out with its blank. */
function styleWithout(token: Token | undefined, property: string): TextChange | undefined {
  if (!token) return undefined
  const written = token.raw.startsWith('"') ? safeJson(token.raw) : token.raw
  if (written === undefined || declarationValue(written, property) === undefined) return undefined
  const kept = withoutDeclaration(written, property)
  return kept
    ? { from: token.from, to: token.to, insert: `style=${JSON.stringify(kept)}` }
    : { from: token.blank, to: token.to, insert: '' }
}

function safeJson(raw: string): string | undefined {
  try {
    const value: unknown = JSON.parse(raw)
    return typeof value === 'string' ? value : undefined
  } catch {
    return undefined
  }
}

/**
 * Says what a shape's tag writes that has no effect (LANG-041): a `radius` on an ellipse,
 * and a `border-radius` in a shape's `style`.
 */
export function checkShapes(root: Node, src: string, findings: Finding[]) {
  walk(root, (n) => {
    if (!isElement(n) || n.line === undefined || n.unknownTag !== undefined) return
    const type = shapeTypeOf(n)
    if (!type) return
    const head = n.src.head
    const tag = readTag(src.slice(head.from, head.to), false)
    if (!tag) return
    const tokens = tokensOf(src, tag, head.from)
    const radius = tokens.find((t) => t.key === 'radius')
    if (type === 'ellipse' && radius)
      findings.push({
        level: 'warning',
        code: 'radius-on-ellipse',
        line: n.line,
        detail: 'radius',
        range: { from: radius.from, to: radius.to },
        fix: { from: radius.blank, to: radius.to, insert: '' },
      })
    const read = text(n, 'style')
    if (read === undefined || declarationValue(read, 'border-radius') === undefined) return
    const style = tokens.find((t) => t.key === 'style')
    const written = style && (style.raw.startsWith('"') ? safeJson(style.raw) : style.raw)
    const corner = written === undefined ? undefined : declarationValue(written, 'border-radius')
    if (!style || corner === undefined) return
    const removed = styleWithout(style, 'border-radius')
    const moved = type === 'rect' && !radius ? radiusFrom(corner, written) : undefined
    const kept = written === undefined ? '' : withoutDeclaration(written, 'border-radius')
    // On a rectangle the corner moves to `radius`, written where the style was.
    const fix =
      type === 'ellipse' || radius
        ? removed
        : moved
          ? {
              from: style.from,
              to: style.to,
              insert: `radius=${moved}${kept ? ` style=${JSON.stringify(kept)}` : ''}`,
            }
          : undefined
    findings.push({
      // Taking out a corner that has no effect keeps what is drawn (LANG-041).
      ...(fix && fix === removed ? { safe: true } : {}),
      level: 'warning',
      code: 'shape-border-radius',
      line: n.line,
      detail: `border-radius: ${corner}`,
      range: { from: style.from, to: style.to },
      ...(fix ? { fix } : {}),
    })
  })
}
