import * as css from 'css-tree'
import { FLOW_COLUMN_PROPERTIES } from './flow-columns'
import { localRoleProperty, ROLE_PROPERTIES } from './role-colours'
import { MATH_FONTS } from './theme-settings'

/** The sides of an element's frame, in CSS order. */
const PADDING_SIDES = ['top', 'right', 'bottom', 'left'] as const

/**
 * The looks an element's `style` takes; what an element is and where it goes stays in Koma
 * attributes (LANG-004). The space between its columns or rows is a look (`gap`, LANG-023), as
 * are a line's thickness and dash (`stroke-width`, `stroke-dasharray`, INS-004), and the line on
 * one side of its frame (`border-bottom` and the rest, LANG-004). So are flow columns (LYT-019).
 */
export const ELEMENT_STYLE_PROPERTIES = new Set([
  'align-content',
  'background-color',
  'border-color',
  'border-style',
  'border-width',
  // One side's line, as CSS names it: `border-bottom: 2px solid #2d287f`, or its width, colour
  // and style alone.
  ...['top', 'right', 'bottom', 'left'].flatMap((side) => [
    `border-${side}`,
    `border-${side}-width`,
    `border-${side}-color`,
    `border-${side}-style`,
  ]),
  'border-radius',
  'box-shadow',
  'color',
  'font-family',
  'font-size',
  'font-style',
  'font-weight',
  'gap',
  // What a column holds is stretched to the column's height only as written (LANG-039).
  'flex',
  'height',
  // The shape of a line's head at its start and at its end, and their size (INS-011).
  '--head-end',
  '--head-end-size',
  '--head-size',
  '--head-start',
  '--head-start-size',
  'letter-spacing',
  'line-height',
  // The font the formulas inside are drawn in, as a theme's `mathFont` names it (RND-003); the
  // innermost element that writes it wins, as CSS inherits a custom property.
  '--math-font',
  '--koma-step-duration',
  ...ROLE_PROPERTIES,
  // A list's bullet, as a symbol or a counter style (THM-008); a list item inherits it.
  'list-style-type',
  'opacity',
  // The room inside the frame, all round or on one side as CSS names it (FP-017, LANG-004).
  'padding',
  ...PADDING_SIDES.map((side) => `padding-${side}`),
  'stroke-dasharray',
  'stroke-width',
  'text-align',
  'text-decoration-line',
  // How a fullwidth bracket at a line's edge is set (THM-020): the words of CSS Text 4.
  'text-spacing-trim',
  ...FLOW_COLUMN_PROPERTIES,
])

/**
 * The words `text-spacing-trim` takes, as CSS Text 4 writes them (THM-020). The validator Koma reads
 * CSS with knows an older draft, without `trim-both`, `trim-all` and `auto`, so they are listed here.
 */
export const TEXT_SPACING_TRIM = [
  'normal',
  'space-all',
  'space-first',
  'trim-start',
  'trim-both',
  'trim-all',
  'auto',
] as const

/** The keywords every property takes. */
const CSS_WIDE = ['inherit', 'initial', 'unset', 'revert', 'revert-layer']

/**
 * The custom property that carries `text-spacing-trim` beside it (THM-020): a browser that does not
 * know a word drops the declaration, so the stand-in for a bracket at a paragraph's edge reads this
 * one, which inherits and cascades the same.
 */
const TEXT_SPACING_TRIM_MIRROR = '--koma-text-spacing-trim'

/**
 * The custom property that carries `list-style-type` beside it (THM-008): a list takes its marker
 * from the nearest element or page whose style, theme CSS or deck CSS sets one, which plain
 * inheritance cannot give, since a browser sets every list's own marker.
 */
const LIST_MARKER_MIRROR = '--koma-list-marker'

/** The declarations mirrored under a custom property of their own, each with its mirror. */
export const MIRRORED_PROPERTIES: ReadonlyMap<string, string> = new Map([
  ['text-spacing-trim', TEXT_SPACING_TRIM_MIRROR],
  ['list-style-type', LIST_MARKER_MIRROR],
])

/**
 * The counter styles every browser draws. Any other bare word is a counter style no one defined,
 * which a browser draws as numbers: a symbol written without quotes (`✔`) would be drawn so.
 */
const COUNTER_STYLES = new Set([
  'none',
  'disc',
  'circle',
  'square',
  'disclosure-open',
  'disclosure-closed',
  'decimal',
  'decimal-leading-zero',
  'lower-roman',
  'upper-roman',
  'lower-greek',
  'lower-alpha',
  'lower-latin',
  'upper-alpha',
  'upper-latin',
  'cjk-decimal',
  'cjk-earthly-branch',
  'cjk-heavenly-stem',
  'cjk-ideographic',
  'hiragana',
  'hiragana-iroha',
  'katakana',
  'katakana-iroha',
  'japanese-informal',
  'japanese-formal',
  'korean-hangul-formal',
  'korean-hanja-informal',
  'korean-hanja-formal',
  'simp-chinese-informal',
  'simp-chinese-formal',
  'trad-chinese-informal',
  'trad-chinese-formal',
  'arabic-indic',
  'armenian',
  'bengali',
  'cambodian',
  'devanagari',
  'ethiopic-numeric',
  'georgian',
  'gujarati',
  'gurmukhi',
  'hebrew',
  'kannada',
  'khmer',
  'lao',
  'malayalam',
  'mongolian',
  'myanmar',
  'oriya',
  'persian',
  'tamil',
  'telugu',
  'thai',
  'tibetan',
])

const NONE: ReadonlySet<string> = new Set()

/** A `style` value drawn elsewhere: its `gap`, between its splits' regions (LANG-023). */
export const DRAWN_ELSEWHERE: ReadonlySet<string> = new Set(['gap'])

/**
 * A figure's line and its corners, which frame its picture rather than the picture and its
 * caption (LANG-004): `border-*` and `border-radius` in a figure's `style`.
 */
export const PICTURE_FRAME: ReadonlySet<string> = new Set(
  [...ELEMENT_STYLE_PROPERTIES].filter((property) => property.startsWith('border')),
)

/** What a figure's `style` gives that is drawn elsewhere than on the figure itself. */
export const FIGURE_DRAWN_ELSEWHERE: ReadonlySet<string> = new Set([
  ...DRAWN_ELSEWHERE,
  ...PICTURE_FRAME,
])

/** The shapes a line's head takes (INS-011): a triangle unless a class or `style` says another. */
export const HEAD_SHAPES = ['triangle', 'stealth', 'open', 'dot', 'diamond'] as const

/** The sizes a line's head takes (INS-011), each a step PowerPoint has; `md` unless written. */
export const HEAD_SIZES = ['sm', 'md', 'lg'] as const

/**
 * The custom properties an element's `style` takes, each with the words it may be: a line's
 * heads (INS-011) and the font of the formulas inside (RND-003).
 */
const CUSTOM_WORDS: Record<string, readonly string[]> = {
  '--math-font': MATH_FONTS,
  '--head-start': HEAD_SHAPES,
  '--head-end': HEAD_SHAPES,
  '--head-size': HEAD_SIZES,
  '--head-start-size': HEAD_SIZES,
  '--head-end-size': HEAD_SIZES,
}

/** A custom property's value, written as one of the words its property takes. */
function customWord(property: string, value: css.CssNode): boolean {
  if (value.type !== 'Value' && value.type !== 'Raw') return false
  const written = css.generate(value).trim().toLowerCase()
  return CUSTOM_WORDS[property]?.includes(written) ?? false
}

/** One of the words `text-spacing-trim` takes (THM-020). */
function spacingTrimWord(value: css.CssNode): boolean {
  if (value.type !== 'Value' || value.children.size !== 1) return false
  const only = value.children.first
  if (only?.type !== 'Identifier') return false
  const word = only.name.toLowerCase()
  return (TEXT_SPACING_TRIM as readonly string[]).includes(word) || CSS_WIDE.includes(word)
}

/** A bullet a list draws as written: a quoted symbol, or a counter style every browser has. */
function drawnBullet(value: css.CssNode): boolean {
  if (value.type !== 'Value' || value.children.size !== 1) return false
  const only = value.children.first
  if (only?.type === 'String') return true
  return only?.type === 'Identifier' && COUNTER_STYLES.has(only.name.toLowerCase())
}

/**
 * Safe supported declarations and diagnostics; the caller keeps the original source intact.
 * `taken` names properties drawn elsewhere than on the element itself, left out of `css`.
 */
export function readElementStyle(
  source: string,
  taken: ReadonlySet<string> = NONE,
  properties: ReadonlySet<string> = ELEMENT_STYLE_PROPERTIES,
  of = 'element',
): { css: string; problems: string[] } {
  if (!source.trim()) return { css: '', problems: [] }
  // The result is a function of its arguments alone: each keystroke reads every style of the deck
  // again, and drawing reads them once more, so a style read before is not parsed again.
  let byProperties = styles.get(taken)
  if (!byProperties) {
    byProperties = new WeakMap()
    styles.set(taken, byProperties)
  }
  let known = byProperties.get(properties)
  if (!known) {
    known = new Map()
    byProperties.set(properties, known)
  }
  const key = `${of}\n${source}`
  let read = known.get(key)
  if (!read) {
    read = readStyle(source, taken, properties, of)
    if (known.size >= STYLES) known.clear()
    known.set(key, read)
  }
  return { css: read.css, problems: [...read.problems] }
}

export const INLINE_TEXT_STYLE_PROPERTIES = new Set([
  'font-family',
  'font-size',
  'font-style',
  'font-weight',
  'color',
  'text-decoration-line',
])

/** LANG-011 allows the same CSS values as an element, for text properties only. */
export function readInlineTextStyle(source: string) {
  return readElementStyle(source, NONE, INLINE_TEXT_STYLE_PROPERTIES, 'span')
}

/** Styles read, by the properties left out and taken, then by what they apply to and say. */
const styles = new WeakMap<
  ReadonlySet<string>,
  WeakMap<ReadonlySet<string>, Map<string, { css: string; problems: readonly string[] }>>
>()
/** How many styles of one kind are kept: more than a large deck writes. */
const STYLES = 4096

function readStyle(
  source: string,
  taken: ReadonlySet<string>,
  properties: ReadonlySet<string>,
  of: string,
): { css: string; problems: string[] } {
  const problems: string[] = []
  let list: css.DeclarationList
  try {
    list = css.parse(source, {
      context: 'declarationList',
      parseCustomProperty: true,
      onParseError: (error) => problems.push(error.message),
    }) as css.DeclarationList
  } catch (error) {
    return { css: '', problems: [String(error)] }
  }
  const accepted: string[] = []
  list.children.forEach((node) => {
    if (node.type !== 'Declaration') {
      problems.push('Unparsed style declaration')
      return
    }
    const property = css.ident.decode(node.property).toLowerCase()
    if (!properties.has(property)) {
      problems.push(`Unsupported ${of} style: ${property}`)
      return
    }
    if (css.find(node.value, (child) => child.type === 'Raw' || child.type === 'Url')) {
      problems.push(`Unsupported ${of} style value: ${property}`)
      return
    }
    const dynamic = css.find(
      node.value,
      (child) => child.type === 'Function' && child.name.toLowerCase() === 'var',
    )
    if (
      property.startsWith('--')
        ? property !== '--koma-step-duration' &&
          (ROLE_PROPERTIES.has(property)
            ? !dynamic && Boolean(css.lexer.matchType('color', node.value).error)
            : !customWord(property, node.value))
        : property === 'text-spacing-trim'
          ? !dynamic && !spacingTrimWord(node.value)
          : !dynamic &&
            (css.lexer.matchProperty(property, node.value).error ||
              (property === 'list-style-type' && !drawnBullet(node.value)))
    ) {
      problems.push(`Invalid ${of} style value: ${property}`)
      return
    }
    if (taken.has(property)) return
    accepted.push(css.generate(node))
    const local = localRoleProperty(property)
    if (local) accepted.push(`${local}:1${node.important ? '!important' : ''}`)
    const mirror = MIRRORED_PROPERTIES.get(property)
    if (mirror)
      accepted.push(`${mirror}:${css.generate(node.value)}${node.important ? '!important' : ''}`)
  })
  return { css: accepted.join(';'), problems }
}

/** The explicitly written winning declaration, separate from the theme's inherited value. */
export function elementStyleValue(source: string, property: string): string | undefined {
  if (!source.trim()) return undefined
  let list: css.DeclarationList
  let broken = false
  try {
    list = css.parse(source, {
      context: 'declarationList',
      parseCustomProperty: true,
      onParseError: () => {
        broken = true
      },
    }) as css.DeclarationList
  } catch {
    return undefined
  }
  if (broken) return undefined
  const matching: css.Declaration[] = []
  list.children.forEach((node) => {
    if (node.type === 'Declaration' && css.ident.decode(node.property).toLowerCase() === property)
      matching.push(node)
  })
  const selected = [...matching].reverse().find((node) => node.important) ?? matching.at(-1)
  return selected ? css.generate(selected.value) : undefined
}

/** A value split at its top-level spaces, so `calc(1em + 2px)` stays whole. */
function spaced(value: string): string[] {
  const parts: string[] = []
  let depth = 0
  let part = ''
  for (const c of value.trim()) {
    if (c === '(') depth += 1
    if (c === ')') depth -= 1
    if (/\s/u.test(c) && depth === 0) {
      if (part) parts.push(part)
      part = ''
    } else part += c
  }
  if (part) parts.push(part)
  return parts
}

/**
 * The padding an element's `style` writes on each side, top, right, bottom, left (FP-017,
 * LANG-004): `padding` with one to four values and each side's own `padding-<side>`, in the
 * order CSS reads them, the later winning and `!important` over the rest. A side it does not
 * write is undefined; undefined as a whole when it writes no padding at all.
 */
export function writtenPaddingSides(
  source: string,
):
  | readonly [string | undefined, string | undefined, string | undefined, string | undefined]
  | undefined {
  if (!source.trim()) return undefined
  let list: css.DeclarationList
  try {
    list = css.parse(source, {
      context: 'declarationList',
      parseCustomProperty: true,
    }) as css.DeclarationList
  } catch {
    return undefined
  }
  const sides: ({ value: string; important: boolean } | undefined)[] = [
    undefined,
    undefined,
    undefined,
    undefined,
  ]
  let written = false
  const put = (index: number, value: string, important: boolean) => {
    if (sides[index]?.important && !important) return
    sides[index] = { value, important }
    written = true
  }
  list.children.forEach((node) => {
    if (node.type !== 'Declaration') return
    const property = css.ident.decode(node.property).toLowerCase()
    const important = Boolean(node.important)
    const value = css.generate(node.value).trim()
    if (property === 'padding') {
      const parts = spaced(value)
      if (!parts.length || parts.length > 4) return
      const [t, r = t, b = t, l = r] = parts as [string, string?, string?, string?]
      for (const [index, part] of [t, r, b, l].entries()) put(index, part as string, important)
      return
    }
    const index = PADDING_SIDES.indexOf(
      property.replace(/^padding-/u, '') as (typeof PADDING_SIDES)[number],
    )
    if (property.startsWith('padding-') && index >= 0) put(index, value, important)
  })
  if (!written) return undefined
  return [sides[0]?.value, sides[1]?.value, sides[2]?.value, sides[3]?.value]
}
