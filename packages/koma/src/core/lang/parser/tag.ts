/**
 * A koma's tag in Koma text (LANG-004, LANG-005): `name #id .class .class key=value …`. The
 * reader, the tagger and the formatter all read tags here, so they agree on what a tag is.
 */

import { BUILTIN_KOMA_TAGS } from '../semantics/koma-tags'
import { type Attr, parseValue, pct, px, str, type Value, word } from '../tree'
import {
  isValueList,
  NUMBER_PATTERN,
  readValueList,
  unquotedScalarKind,
  writeValueList,
} from './value-kinds'

export const SLOT_NAMES: ReadonlySet<string> = new Set(
  Object.entries(BUILTIN_KOMA_TAGS)
    .filter(([, definition]) => definition.defaultSlot)
    .map(([name]) => name),
)
export const RESERVED: ReadonlySet<string> = new Set(
  Object.entries(BUILTIN_KOMA_TAGS)
    .filter(([, definition]) => !definition.defaultSlot)
    .map(([name]) => name),
)
/** A bare word, which the tag grammar does not have (LANG-004): kept as written and reported. */
const WORD = /^[A-Za-z][\w-]*$/
/**
 * The units each length attribute takes (LANG-004): a place and a size in percent of the box it is
 * in or in logical pixels, a line's ends in logical pixels. 0 needs no unit.
 */
const LENGTH_UNITS: Record<string, readonly string[]> = {
  x: ['%', 'px'],
  y: ['%', 'px'],
  w: ['%', 'px'],
  h: ['%', 'px'],
  x1: ['px'],
  y1: ['px'],
  x2: ['px'],
  y2: ['px'],
}
const SHAPE_LENGTH_UNITS: Record<string, readonly string[]> = { radius: ['%', 'px'] }
const SHAPE_NAMES: ReadonlySet<string> = new Set(['shape'])

/** The units a length attribute takes on an element of `name`, undefined when it is no length. */
function unitsOf(key: string, name?: string | null): readonly string[] | undefined {
  if (Object.hasOwn(LENGTH_UNITS, key)) return LENGTH_UNITS[key]
  if (name && SHAPE_NAMES.has(name) && Object.hasOwn(SHAPE_LENGTH_UNITS, key))
    return SHAPE_LENGTH_UNITS[key]
  return undefined
}
const ZERO = /^-?0+(?:\.0+)?$/
const NUMERIC = new Set(['step', 'weight', 'rotate'])

/** Decode only a complete JSON-style quoted string. */
export function quoted(raw: string): string | undefined {
  if (!raw.startsWith('"')) return undefined
  try {
    const value: unknown = JSON.parse(raw)
    return typeof value === 'string' ? value : undefined
  } catch {
    return undefined
  }
}

type LengthProblem = 'missing-unit' | 'bad-unit' | 'bad-value'

/**
 * Why a length attribute's value is not one (LANG-004): a number with no unit or a unit it does
 * not take. A place may be below 0. Quotes do not change a length's meaning.
 */
function lengthProblem(key: string, raw: string, name?: string | null): LengthProblem | undefined {
  const units = unitsOf(key, name)
  if (!units) return undefined
  if (raw.startsWith('"')) {
    const decoded = quoted(raw)
    if (decoded === undefined) return 'bad-unit'
    raw = decoded
  }
  if (ZERO.test(raw)) return undefined
  if (NUMBER_PATTERN.test(raw)) return 'missing-unit'
  const v = parseValue(raw)
  return v.type !== 'length' || !units.includes(v.unit) ? 'bad-unit' : undefined
}

/** The tag of a box and its original token positions. */
export interface Tag {
  name: string | null
  id: string | null
  classes: string[]
  attrs: Attr[]
  /** Length attributes left out for their value (LANG-004): the source keeps them as written. */
  problems: { key: string; code: LengthProblem; token: { at: number; t: string } }[]
  /**
   * Bare words written among the attributes of a tag that ends with `:` (LANG-004). They have no
   * meaning: the source keeps them as written and each is reported (`bare-word`).
   */
  bareWords: { t: string; at: number }[]
  /** Offset in the tag text where the content starts, or its length when there is none. */
  contentAt: number
  /** Offset in the tag text just after the last tag token. */
  end: number
  /** Whether the tag ends with `:` (LANG-004, LANG-005). */
  colon: boolean
  tokens: { t: string; at: number }[]
}

export const SELECTOR =
  /^("(?:\\.|[^"\\])*"|[\p{L}_][\p{L}\p{N}\p{M}\p{S}_-]*)?(#[\p{L}\p{N}_-]+)?((?:\.[\p{L}\p{N}_-]+)*)$/u
export const SELECTOR_PART = /^[#.][\p{L}\p{N}_-]+$/u
export const ATTRIBUTE_ASSIGNMENT = /^([A-Za-z][\w-]*)=(.+)$/s
/** A quoted string on one line, and parentheses on one line nested up to three deep. */
const QUOTED_STRING = String.raw`"(?:\\.|[^"\\\n])*"`
const PAREN_1 = String.raw`\((?:${QUOTED_STRING}|[^()"\n])*\)`
const PAREN_2 = String.raw`\((?:${QUOTED_STRING}|[^()"\n]|${PAREN_1})*\)`
const PAREN_3 = String.raw`\((?:${QUOTED_STRING}|[^()"\n]|${PAREN_2})*\)`
/**
 * A tag's words: `key="quoted value"` and `key=(a list, "of values")` stay one word (LANG-037),
 * so a `:` or `]` in a list's string is the value's. A list ends a word only where a word may end
 * (`f=(1-x)*x` is one word of no kind). A list left open, with its whole inner lists, runs to
 * the next `:` or `]` outside quotes, or to a blank before the next `key=`, so the attributes
 * after it stay their own.
 */
export const TOKEN = new RegExp(
  String.raw`[A-Za-z][\w-]*="(?:\\.|[^"\\])*"|[A-Za-z][\w-]*=${PAREN_3}(?=[\s:\]]|$)|[A-Za-z][\w-]*=\((?:${QUOTED_STRING}|${PAREN_2}|(?!\s+[A-Za-z][\w-]*=)[^"():\]\n])*(?=[\s:\]]|$)|"(?:\\.|[^"\\])*"(?:#[\p{L}\p{N}_-]+)?(?:\.[\p{L}\p{N}_-]+)*(?::)?|\S+`,
  'gu',
)

export function textValue(key: string, raw: string, name?: string | null): Value {
  const units = unitsOf(key, name)
  const numeric = NUMERIC.has(key)
  if (isValueList(raw)) {
    const list = readValueList(raw)
    return 'items' in list
      ? { type: 'list', items: list.items }
      : { type: 'list', items: [], problem: list.problem, written: raw }
  }
  if (raw.startsWith('"')) {
    const decoded = quoted(raw)
    if (decoded === undefined) return str(raw.slice(1, -1))
    if (units || numeric) {
      if (ZERO.test(decoded) && units) return units.includes('%') ? pct(0) : px(0)
      return parseValue(decoded)
    }
    const kind = unquotedScalarKind(decoded)
    return kind === 'word' || kind === 'hash' ? word(decoded) : str(decoded)
  }
  if (ZERO.test(raw) && units) return units.includes('%') ? pct(0) : px(0)
  // Unquoted text of no kind reads as the string it is, and is said (LANG-036).
  return unquotedScalarKind(raw) === undefined && !units ? str(raw) : parseValue(raw)
}

/**
 * An attribute as the formatter writes it (LANG-019, LANG-036, LANG-037): a list as `(a, b)`, a
 * list written as a quoted value with blanks as the list it is, a value of a kind without its
 * quotes when it means the same, and unquoted text of no kind in quotes. A value that cannot be
 * read stays as written.
 */
export function formatTagToken(token: string): string {
  const match = ATTRIBUTE_ASSIGNMENT.exec(token)
  if (!match) return token
  const [, key = '', raw = ''] = match
  if (isValueList(raw)) {
    const list = readValueList(raw)
    return 'items' in list ? `${key}=${writeValueList(list.items)}` : token
  }
  if (!raw.startsWith('"')) {
    if (
      raw.startsWith('{') ||
      unquotedScalarKind(raw) !== undefined ||
      Object.hasOwn(LENGTH_UNITS, key)
    )
      return token
    const value = JSON.stringify(raw)
    return JSON.stringify(textValue(key, raw)) === JSON.stringify(textValue(key, value))
      ? `${key}=${value}`
      : token
  }
  const value = quoted(raw)
  if (value === undefined || !value || unquotedScalarKind(value) === undefined) return token
  const candidate = `${key}=${value}`
  // A terminal colon belongs to the tag, so this cannot be written as a bare value.
  if (candidate.endsWith(':')) return token
  return JSON.stringify(textValue(key, raw)) === JSON.stringify(textValue(key, value))
    ? candidate
    : token
}

/**
 * Reads a tag (LANG-004, LANG-005). `:` ends a tag; a multiline opener may have no text after
 * it. On a one-line box without it, a tag of only attributes has no content; any other word
 * makes the line text. A bare word before the `:` of a tag that names an element (a known name,
 * an id or a class) stays in the tag as a word with no meaning. Returns null when the text is not
 * a tag, so it stays text.
 */
export function readTag(text: string, oneLine: boolean): Tag | null {
  let named = false
  const isPart = (t: string) =>
    SELECTOR_PART.test(t) || ATTRIBUTE_ASSIGNMENT.test(t) || (named && WORD.test(t))
  const toks: { t: string; at: number }[] = []
  let colonAt = -1
  let parts = true
  for (const match of text.matchAll(TOKEN)) {
    const tok = { t: match[0], at: match.index }
    const j = toks.length
    if (j === 0) named = namesElement(tok.t)
    // A selector's colon, or a standalone colon after attributes, is unambiguous even
    // without a following space. Leave the remaining characters in the original payload.
    const joined =
      j === 0 && tok.t.startsWith('"')
        ? tok.t.endsWith(':')
          ? tok.t.length - 1
          : -1
        : tok.t.indexOf(':')
    const separate = j > 0 && SELECTOR_PART.test(joined < 0 ? tok.t : tok.t.slice(0, joined))
    if (separate) named = true
    if (
      joined >= 0 &&
      parts &&
      (j === 0
        ? SELECTOR.test(tok.t.slice(0, joined))
        : joined === 0 || separate || (named && WORD.test(tok.t.slice(0, joined))))
    )
      tok.t = tok.t.slice(0, joined + 1)
    toks.push(tok)
    const bare = tok.t.slice(0, -1)
    if (
      tok.t.endsWith(':') &&
      parts &&
      (j === 0 ? bare !== '' && SELECTOR.test(bare) : bare === '' || isPart(bare))
    ) {
      // The remaining text is payload, not tag tokens; keep its original offset.
      colonAt = j
      break
    }
    if (j > 0 && !isPart(tok.t)) parts = false
  }
  const first = toks[0]
  if (!first) return null
  // Where the tag ends: at a `:` (on the name, on a part, or alone), or after the last part.
  let last = toks.length - 1
  let colon = false
  let contentAt = text.length
  {
    const k = colonAt
    if (k >= 0) {
      const tok = toks[k] ?? first
      colon = true
      contentAt = tok.at + tok.t.length
      // A multiline opener has no same-line payload; preserve such lines as text.
      if (!oneLine && text.slice(contentAt).trim() !== '') return null
      toks[k] = { t: tok.t.slice(0, -1), at: tok.at }
      last = toks[k]?.t === '' ? k - 1 : k
    } else if (oneLine && !toks.slice(1).every((x) => isPart(x.t))) {
      // Content needs a colon (LANG-005): without one, words that are not tag parts make
      // the line text, never an element whose content starts after the name.
      return null
    }
  }
  return tagFromTokens(toks.slice(0, last + 1), colon, contentAt)
}

/** Read physical attribute continuation lines and keep their original UTF-16 offsets (LANG-005). */
export function readContinuedTag(
  first: string,
  lines: readonly string[],
  firstLine: number,
  indent: number,
): { tag: Tag; lastLine: number; end: number } | undefined {
  const continuedPart = ({ t }: { t: string }) => {
    if (SELECTOR_PART.test(t)) return true
    const raw = ATTRIBUTE_ASSIGNMENT.exec(t)?.[2]
    if (raw === undefined) return false
    // A list that cannot be read stays a part of the tag, said as bad-value (LANG-037).
    if (raw.startsWith('(')) return true
    return raw.startsWith('"') ? /^"(?:\\.|[^"\\])*"$/.test(raw) : !/[[\]"\\]/.test(raw)
  }
  // As with a one-line element, read an empty body up to its closing bracket.
  const beforeEmptyCloser = (line: string) => line.replace(/:\][ \t]*\r?$/, ':')
  const margin = ' '.repeat(indent + 2)
  let text = first
  let tag = readTag(text.replace(/\r$/, ''), false)
  if (!tag || tag.colon || !tag.tokens.slice(1).every(continuedPart)) return undefined
  let lastLine = firstLine
  for (let index = firstLine + 1; index < lines.length; index++) {
    const line = lines[index] ?? ''
    if (!line.startsWith(margin)) break
    const part = line.slice(margin.length).replace(/\r$/, '')
    if (!part || /^[ \t]/.test(part)) break
    // Validate one physical line before joining it, so a quote cannot run across a line break.
    const row = readTag(`box ${beforeEmptyCloser(part)}`, true)
    if (!row?.tokens.slice(1).every(continuedPart)) break
    if (row.tokens.length < 2 && !row.colon) break
    text += `\n${line}`
    tag = readTag(beforeEmptyCloser(text.replace(/\r$/, '')), true)
    if (!tag) return undefined
    lastLine = index
    if (tag.colon) break
  }
  return lastLine === firstLine
    ? undefined
    : { tag: tag, lastLine, end: text.replace(/\r$/, '').length }
}

/** Interpret already-tokenized authored tag parts; no document or body scanning. */
function tagFromTokens(
  toks: readonly { t: string; at: number }[],
  colon: boolean,
  contentAt: number,
): Tag | null {
  const first = toks[0]
  if (!first) return null
  const sel = SELECTOR.exec(toks[0]?.t ?? '')
  if (!sel) return null
  const name = sel[1]?.startsWith('"') ? quoted(sel[1]) : sel[1]
  if (sel[1]?.startsWith('"') && name === undefined) return null
  const tag: Tag = {
    name: name ?? null,
    id: sel[2] ? sel[2].slice(1) : null,
    classes: sel[3] ? sel[3].split('.').filter(Boolean) : [],
    attrs: [],
    problems: [],
    bareWords: [],
    contentAt,
    end: first.at + (toks[0]?.t ?? '').length,
    tokens: [toks[0] ?? first],
    colon,
  }
  for (const tok of toks.slice(1)) {
    if (SELECTOR_PART.test(tok.t)) {
      const value = tok.t.slice(1)
      if (tok.t.startsWith('.')) tag.classes.push(value)
      else if (tag.id === null) tag.id = value
      else tag.attrs.push(['id', word(value)])
    } else {
      const m = ATTRIBUTE_ASSIGNMENT.exec(tok.t)
      const raw = m?.[2] ?? ''
      const key = m?.[1] ?? ''
      // A `{` starting an unquoted value is reserved (LANG-037).
      const problem =
        m && ((raw.startsWith('"') && quoted(raw) === undefined) || raw.startsWith('{'))
          ? 'bad-value'
          : m && lengthProblem(key, raw, tag.name)
      if (m && problem) tag.problems.push({ key, code: problem, token: tok })
      else if (m) tag.attrs.push([key, textValue(key, raw, tag.name)])
      else if (colon && WORD.test(tok.t)) tag.bareWords.push(tok)
      else return null
    }
    tag.tokens.push(tok)
    tag.end = tok.at + tok.t.length
  }
  return tag
}

/**
 * The standard words of a tag's first word that joins its name, `#id` and classes, as `box#id.card`
 * (retired in 0.2, LANG-004): `['box', '#id', '.card']`. Undefined for a first word of one part.
 */
export function joinedSelector(first: string): string[] | undefined {
  const sel = SELECTOR.exec(first)
  if (!sel) return undefined
  const [, name, id, classes = ''] = sel
  const parts = [
    name,
    id,
    ...classes
      .split('.')
      .filter(Boolean)
      .map((part) => `.${part}`),
  ].filter((part): part is string => !!part)
  return parts.length > 1 ? parts : undefined
}

/** Whether a tag makes a koma (LANG-006): every element ends its tag with `:`. */
export const makesKoma = (h: Tag): boolean => h.colon

/**
 * Whether a tag without its `:` was written as an element (LANG-006): beside its name it has an
 * attribute, including an assignment rejected for its value. A name alone, as in `[title]`
 * or `[NOTE]`, is text.
 */
export const looksLikeKoma = (h: Tag): boolean =>
  !h.colon && (h.id !== null || h.classes.length > 0 || h.attrs.length > 0 || h.problems.length > 0)

/** Whether a tag's first word names an element: a known name, or an id or a class beside it. */
function namesElement(first: string): boolean {
  const sel = SELECTOR.exec(first.endsWith(':') ? first.slice(0, -1) : first)
  if (!sel) return false
  const name = sel[1] ?? 'box'
  return Boolean(sel[2] || sel[3] || SLOT_NAMES.has(name) || RESERVED.has(name))
}
