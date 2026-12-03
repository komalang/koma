/**
 * Attributes say what an element is and where it goes; its class and its `style` say how it looks
 * (LANG-004). A look written as an attribute (`gap=`, `opacity=`, `color=`, `fill=` …) has no
 * effect: it is kept as written and said (`presentation-attribute`), with the one change that moves it
 * into `style` when the look reads there as written. A line's `h=` is said too: a line goes from
 * one end to the other and has no height (`line-no-height`).
 *
 * An attribute with no prefix belongs to the language; an author's own is written with `data-`.
 * One the language does not have is kept as written, has no effect and is said
 * (`unknown-attribute`); a `data-` attribute is kept and is not.
 */

import type { Finding } from '../../core'
import { ELEMENT_STYLE_PROPERTIES, readElementStyle } from '../../css/element-style'
import { ATTRIBUTE_ORDER } from '../../parser/attribute-order'
import { ATTRIBUTE_ASSIGNMENT, quoted, type Tag } from '../../parser/tag'

/** Looks written under a name of their own: the property of `style` each one is. */
const OTHER_NAMES: Record<string, string | undefined> = {
  background: 'background-color',
  fill: 'background-color',
  // A fill's opacity has no one property on a box; a curve's is its own (LANG-031).
  'fill-opacity': undefined,
  // A shape's stroke is its frame and a line's is its colour, so there is no one place to move it.
  stroke: undefined,
  border: undefined,
  shadow: 'box-shadow',
  radius: 'border-radius',
}

/** A curve's area and outline (LANG-031): attributes of its own, not looks to move into `style`. */
const CURVE_PAINT: ReadonlySet<string> = new Set(['fill', 'fill-opacity', 'stroke', 'baseline'])

/** The attributes the language has besides looks: what every tag may write (LANG-004). */
const LANGUAGE_ATTRIBUTES: ReadonlySet<string> = new Set([...ATTRIBUTE_ORDER, 'name', 'role'])

/** Whether `key` is an author's own attribute, which the language leaves alone (LANG-004). */
const isAuthorAttribute = (key: string) => /^data-./u.test(key)

/** The property of `style` a look attribute is, `null` when it is a look with no one place. */
function lookProperty(key: string): string | null | undefined {
  if (ELEMENT_STYLE_PROPERTIES.has(key)) return key
  if (Object.hasOwn(OTHER_NAMES, key)) return OTHER_NAMES[key] ?? null
  return undefined
}

/** A written attribute value as text: its quotes taken off. */
const decoded = (raw: string): string | undefined => (raw.startsWith('"') ? quoted(raw) : raw)

interface Token {
  key: string
  raw: string
  /** Where the token is in the document, and where the blank before it begins. */
  from: number
  to: number
  blank: number
}

function tokensOf(src: string, h: Tag, tagFrom: number): Token[] {
  return h.tokens.slice(1).flatMap((tok) => {
    const m = ATTRIBUTE_ASSIGNMENT.exec(tok.t)
    if (!m) return []
    const from = tagFrom + tok.at
    let blank = from
    while (blank > tagFrom && /[ \t]/u.test(src[blank - 1] ?? '')) blank--
    return [{ key: m[1] ?? '', raw: m[2] ?? '', from, to: from + tok.t.length, blank }]
  })
}

/** The declaration a look attribute is in `style`, when its value reads there as written. */
function declarationOf(look: Token, property: string): string | undefined {
  const value = decoded(look.raw)
  if (value === undefined || value.trim() === '') return undefined
  const declaration = `${property}: ${value.trim()}`
  return readElementStyle(declaration).problems.length ? undefined : declaration
}

/**
 * The one change that takes every look in `moved` out of the tag and writes it in `style`, added
 * to a style already written or in a new one where the first look was. Each look's finding offers
 * this same change, so applying any one of them, or all as `koma check --write --unsafe` does,
 * writes one `style`.
 */
function moveToStyle(src: string, tokens: Token[], moved: { look: Token; declaration: string }[]) {
  const first = moved[0]
  if (!first) return undefined
  const style = tokens.find((t) => t.key === 'style')
  const written = style ? decoded(style.raw) : ''
  if (written === undefined) return undefined
  const kept = written.trim().replace(/;\s*$/u, '')
  const declarations = [...(kept ? [kept] : []), ...moved.map((m) => m.declaration)].join('; ')
  const next = `style=${JSON.stringify(declarations)}`
  const edits = [
    ...moved.map(({ look }, i) =>
      // Without a style, the first look's place takes the new one.
      !style && i === 0
        ? { from: look.from, to: look.to, insert: next }
        : { from: look.blank, to: look.to, insert: '' },
    ),
    ...(style ? [{ from: style.from, to: style.to, insert: next }] : []),
  ].sort((x, y) => y.from - x.from)
  const from = Math.min(...edits.map((e) => e.from))
  const to = Math.max(...edits.map((e) => e.to))
  let insert = src.slice(from, to)
  for (const edit of edits)
    insert = insert.slice(0, edit.from - from) + edit.insert + insert.slice(edit.to - from)
  return { from, to, insert }
}

/**
 * What a tag says about the looks it writes as attributes, the attributes the language does not
 * have, and a line's height (LANG-004).
 */
export function lookAttributeFindings(
  src: string,
  h: Tag,
  name: string,
  tagFrom: number,
  line: number,
): Finding[] {
  const tokens = tokensOf(src, h, tagFrom).filter(
    (token) =>
      !(token.key === 'radius' && name === 'shape') &&
      !(name === 'curve' && CURVE_PAINT.has(token.key)),
  )
  const moved = tokens.flatMap((look) => {
    const property = lookProperty(look.key)
    const declaration = property ? declarationOf(look, property) : undefined
    return declaration ? [{ look, declaration }] : []
  })
  const fix = moveToStyle(src, tokens, moved)
  const findings: Finding[] = []
  for (const token of tokens) {
    if (name === 'line' && token.key === 'h') {
      findings.push({
        level: 'warning',
        code: 'line-no-height',
        line,
        detail: 'h',
        range: { from: token.from, to: token.to },
        fix: { from: token.blank, to: token.to, insert: '' },
      })
      continue
    }
    if (lookProperty(token.key) === undefined) {
      if (!LANGUAGE_ATTRIBUTES.has(token.key) && !isAuthorAttribute(token.key))
        findings.push({
          level: 'warning',
          code: 'unknown-attribute',
          line,
          detail: token.key,
          range: { from: token.from, to: token.to },
        })
      continue
    }
    const movable = fix && moved.some((m) => m.look === token)
    findings.push({
      level: 'warning',
      code: 'presentation-attribute',
      line,
      detail: token.key,
      range: { from: token.from, to: token.to },
      ...(movable ? { fix } : {}),
    })
  }
  return findings
}
