/**
 * The kinds of an attribute's value, decided by how it is written (LANG-036), and the list of
 * values in parentheses (LANG-037). Only a word, a number, a percentage, a dimension and a value
 * starting with `#` may go unquoted; a string is always quoted; several values are written as a
 * list `(a, b)`. What a value means (which units an attribute takes, a colour or a reference)
 * is left to the attribute. This module reads text only, so the tree, the tag reader and the
 * formatter can all use it.
 */

/** The kinds a value written without quotes may have (LANG-036). */
export type UnquotedScalarKind = 'word' | 'number' | 'percentage' | 'dimension' | 'hash'
/** The kind of a whole attribute value (KAST-003): `invalid` is unquoted text of no kind. */
export type ValueKind = UnquotedScalarKind | 'quotedString' | 'valueList' | 'invalid'
/** The kind of one item of a list (LANG-037): more than one word is an expression. */
export type ValueListItemKind = UnquotedScalarKind | 'quotedString' | 'valueList' | 'expression'

/** One item of a list as written: its kind, its text and where it starts in the value. */
export interface ValueListItem {
  kind: ValueListItemKind
  /** The item as written, without the blanks around it. */
  value: string
  /** UTF-16 offset of the item in the attribute's value. */
  at: number
  /** The items of an item that is itself a list. */
  items?: ValueListItem[]
}

/** Why a value in parentheses is not a list (LANG-037). */
export type ValueListProblem = 'unclosed' | 'trailing-comma' | 'empty-item' | 'bad-item'

export type ValueListRead = { items: ValueListItem[] } | { problem: ValueListProblem }

const NUMBER = String.raw`[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?`
/**
 * The units CSS defines (LANG-036): lengths, angles, times, resolutions and `fr`. Case does not
 * matter. Which of them an attribute takes is the attribute's (LANG-004).
 */
const UNITS = [
  'px',
  'cm',
  'mm',
  'q',
  'in',
  'pt',
  'pc',
  'em',
  'rem',
  'ex',
  'rex',
  'cap',
  'rcap',
  'ch',
  'rch',
  'ic',
  'ric',
  'lh',
  'rlh',
  'vw',
  'vh',
  'vi',
  'vb',
  'vmin',
  'vmax',
  'svw',
  'svh',
  'svi',
  'svb',
  'svmin',
  'svmax',
  'lvw',
  'lvh',
  'lvi',
  'lvb',
  'lvmin',
  'lvmax',
  'dvw',
  'dvh',
  'dvi',
  'dvb',
  'dvmin',
  'dvmax',
  'cqw',
  'cqh',
  'cqi',
  'cqb',
  'cqmin',
  'cqmax',
  'deg',
  'grad',
  'rad',
  'turn',
  's',
  'ms',
  'dpi',
  'dpcm',
  'dppx',
  'x',
  'fr',
]
/** A CSS number: a sign, a fraction (`.5`, not `1.`) and an exponent may be written. */
export const NUMBER_PATTERN = new RegExp(`^${NUMBER}$`)
const PERCENTAGE = new RegExp(`^${NUMBER}%$`)
const DIMENSION = new RegExp(`^${NUMBER}(?:${UNITS.join('|')})$`, 'i')
// The id characters a selector takes (`#図1`), so a reference to any element reads (LANG-036).
const HASH = /^#[\p{L}\p{N}_-]+$/u
const WORD = /^[A-Za-z][A-Za-z0-9_-]*$/

/** The kind of a value written without quotes, or undefined when it has none (LANG-036). */
export function unquotedScalarKind(raw: string): UnquotedScalarKind | undefined {
  if (NUMBER_PATTERN.test(raw)) return 'number'
  if (PERCENTAGE.test(raw)) return 'percentage'
  if (DIMENSION.test(raw)) return 'dimension'
  if (HASH.test(raw)) return 'hash'
  if (WORD.test(raw)) return 'word'
  return undefined
}

/** The kind of a whole attribute value as written (KAST-003). */
export function valueKind(raw: string): ValueKind {
  if (raw.startsWith('"')) return readQuotedString(raw) === undefined ? 'invalid' : 'quotedString'
  if (isValueList(raw)) return 'items' in readValueList(raw) ? 'valueList' : 'invalid'
  return unquotedScalarKind(raw) ?? 'invalid'
}

/**
 * Whether an unquoted value is written as a list (LANG-037): it starts with `(` and its first
 * parenthesis closes at its end, or never closes (a list left open). A value whose parenthesis
 * closes before its end, as `(1-x)*x` or `(draft)v2`, is text of no kind.
 */
export function isValueList(raw: string): boolean {
  if (!raw.startsWith('(')) return false
  let depth = 0
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i]
    if (c === '"') {
      i++
      while (i < raw.length && raw[i] !== '"') i += raw[i] === '\\' ? 2 : 1
    } else if (c === '(') depth++
    else if (c === ')' && --depth === 0) return i === raw.length - 1
  }
  return true
}

/** Whether a list holds an expression anywhere in it (LANG-037). */
export const holdsExpression = (items: readonly ValueListItem[]): boolean =>
  items.some((item) => item.kind === 'expression' || holdsExpression(item.items ?? []))

/** A share of a picture as `crop` takes it (LANG-004): a percentage from 0, or 0. */
export function shareOf(value: string): number | undefined {
  if (NUMBER_PATTERN.test(value)) return Number(value) === 0 ? 0 : undefined
  if (!PERCENTAGE.test(value)) return undefined
  const n = Number(value.slice(0, -1))
  return n >= 0 ? n / 100 : undefined
}

/** A ratio as `widths` takes it (TBL-007): a CSS number above 0. */
export function ratioOf(value: string): number | undefined {
  const n = NUMBER_PATTERN.test(value) ? Number(value) : Number.NaN
  return Number.isFinite(n) && n > 0 ? n : undefined
}

/** A complete JSON-style quoted string, decoded. */
function readQuotedString(raw: string): string | undefined {
  try {
    const value: unknown = JSON.parse(raw)
    return typeof value === 'string' ? value : undefined
  } catch {
    return undefined
  }
}

const BLANK = /[ \t]/

/**
 * Reads a list written in parentheses (LANG-037): items apart by commas, blanks around them free.
 * An item is a quoted string, a list, or else the text up to the next comma or closing
 * parenthesis outside parentheses: one word of a kind is that kind, anything more an
 * expression. A trailing comma, an empty item and a list left open are not lists.
 */
export function readValueList(raw: string): ValueListRead {
  const read = listAt(raw, 0)
  if ('problem' in read) return read
  // Nothing may follow the closing parenthesis.
  return read.end === raw.length ? { items: read.items } : { problem: 'bad-item' }
}

type ListAt = { items: ValueListItem[]; end: number } | { problem: ValueListProblem }

function listAt(raw: string, start: number): ListAt {
  const items: ValueListItem[] = []
  let at = start + 1
  const skip = () => {
    while (BLANK.test(raw[at] ?? '')) at++
  }
  skip()
  if (raw[at] === ')') return { items, end: at + 1 }
  for (;;) {
    skip()
    if (at >= raw.length) return { problem: 'unclosed' }
    const item = itemAt(raw, at)
    if ('problem' in item) return item
    items.push(item.item)
    at = item.end
    skip()
    const next = raw[at]
    if (next === ')') return { items, end: at + 1 }
    if (next !== ',') return { problem: at >= raw.length ? 'unclosed' : 'bad-item' }
    at++
    skip()
    if (raw[at] === ')') return { problem: 'trailing-comma' }
  }
}

function itemAt(
  raw: string,
  at: number,
): { item: ValueListItem; end: number } | { problem: ValueListProblem } {
  if (raw[at] === '"') {
    let end = at + 1
    while (end < raw.length && raw[end] !== '"') end += raw[end] === '\\' ? 2 : 1
    if (end >= raw.length) return { problem: 'unclosed' }
    const value = raw.slice(at, end + 1)
    if (readQuotedString(value) === undefined) return { problem: 'bad-item' }
    return { item: { kind: 'quotedString', value, at }, end: end + 1 }
  }
  if (raw[at] === '(') {
    const inner = listAt(raw, at)
    if ('items' in inner) {
      let after = inner.end
      while (BLANK.test(raw[after] ?? '')) after++
      if (raw[after] === ',' || raw[after] === ')')
        return {
          item: { kind: 'valueList', value: raw.slice(at, inner.end), at, items: inner.items },
          end: inner.end,
        }
    }
  }
  // An expression: up to a comma or a closing parenthesis outside its own parentheses.
  let depth = 0
  let end = at
  for (; end < raw.length; end++) {
    const c = raw[end]
    if (c === '"') return { problem: 'bad-item' }
    if (c === '(') depth++
    else if (c === ')') {
      if (depth === 0) break
      depth--
    } else if (c === ',' && depth === 0) break
  }
  if (depth > 0 || end >= raw.length) return { problem: 'unclosed' }
  const value = raw.slice(at, end).trimEnd()
  if (!value) return { problem: 'empty-item' }
  return {
    item: { kind: unquotedScalarKind(value) ?? 'expression', value, at },
    end: at + value.length,
  }
}

/** A list written as the formatter writes it (LANG-019): `(a, b)`, `((1, 2), (3, 4))`. */
export function writeValueList(items: readonly ValueListItem[]): string {
  return `(${items.map((item) => (item.items ? writeValueList(item.items) : item.value)).join(', ')})`
}

/** The items of a list of plain values, each one's kind read from its text. */
export function listItems(values: readonly string[]): ValueListItem[] {
  const written = `(${values.map((value) => value.trim()).join(', ')})`
  const read = readValueList(written)
  return 'items' in read ? read.items : []
}

/** What each attribute that takes a list takes (LANG-037): how many items, and of what. */
interface ListShape {
  /** Exactly this many items, or at least `min`. */
  count?: number
  min?: number
  item: 'share' | 'number' | 'expression' | 'pair' | 'name' | 'step'
}

const LIST_ATTRIBUTES: Readonly<Record<string, ListShape>> = {
  // From the top, right, bottom and left, as CSS `inset()` (LANG-004).
  crop: { count: 4, item: 'share' },
  widths: { min: 1, item: 'number' },
  domain: { count: 2, item: 'expression' },
  range: { count: 2, item: 'expression' },
  // Any number of points, each `(x, y)` in logical px (INS-015).
  points: { min: 2, item: 'pair' },
  // A chart's names for its formulas, one per series (CHT-001).
  labels: { min: 1, item: 'name' },
  // The step of each item a box shows one at a time, 0 for shown from the start (LANG-045).
  'step-items': { min: 1, item: 'step' },
}

/** Whether `key` takes a list (LANG-037). */
export const takesList = (key: string): boolean => Object.hasOwn(LIST_ATTRIBUTES, key)

/** An expression item; a list of one plain item stands for that item in parentheses. */
const expression = (item: ValueListItem): boolean =>
  item.kind === 'number' ||
  item.kind === 'word' ||
  item.kind === 'expression' ||
  (item.kind === 'valueList' &&
    item.items?.length === 1 &&
    expression(item.items[0] as ValueListItem))

function itemFits(shape: ListShape, item: ValueListItem): boolean {
  switch (shape.item) {
    case 'share':
      return (
        (item.kind === 'percentage' || item.kind === 'number') && shareOf(item.value) !== undefined
      )
    case 'number':
      return item.kind === 'number' && ratioOf(item.value) !== undefined
    case 'expression':
      return expression(item)
    case 'pair':
      return item.kind === 'valueList' && item.items?.length === 2 && item.items.every(isNumber)
    case 'name':
      return item.kind !== 'valueList'
    case 'step':
      return (
        item.kind === 'number' &&
        /^\d+$/u.test(item.value) &&
        Number.isSafeInteger(Number(item.value))
      )
  }
}
const isNumber = (item: ValueListItem) => item.kind === 'number'

/**
 * Why `items` cannot be the value of `key` (LANG-037): another number of items than the
 * attribute takes, or an item of another kind (an expression where only numbers are read).
 * Undefined when it can, or when `key` takes no list.
 */
export function listProblem(key: string, items: readonly ValueListItem[]): string | undefined {
  const shape = Object.hasOwn(LIST_ATTRIBUTES, key) ? LIST_ATTRIBUTES[key] : undefined
  if (!shape) return undefined
  if (shape.count !== undefined && items.length !== shape.count)
    return `${shape.count} items, ${items.length} written`
  if (shape.min !== undefined && items.length < shape.min)
    return `at least ${shape.min} items, ${items.length} written`
  return items.every((item) => itemFits(shape, item)) ? undefined : 'item'
}

const itemText = (item: ValueListItem): string => {
  if (item.kind === 'valueList')
    return item.items?.length === 1
      ? `(${itemText(item.items[0] as ValueListItem)})`
      : (item.items ?? []).map(itemText).join(',')
  if (item.kind === 'quotedString') return readQuotedString(item.value) ?? item.value
  return item.kind === 'expression' && /\s/.test(item.value) ? `(${item.value})` : item.value
}

/**
 * A list as the text its attribute's reader takes (LANG-037): items apart by a space, a point's
 * two numbers by a comma, an expression with blanks in parentheses, as the quoted lists written
 * before lists had their own form. Undefined when `key` cannot take the list, so the attribute
 * reads as one that cannot be read.
 */
export function listText(key: string, items: readonly ValueListItem[]): string | undefined {
  if (!takesList(key) || listProblem(key, items) !== undefined) return undefined
  return items.map(itemText).join(' ')
}
