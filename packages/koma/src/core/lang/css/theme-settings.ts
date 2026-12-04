import {
  builtinKomaTag,
  isCustomKomaTagName,
  type KomaTagDeclarations,
} from '../semantics/koma-tags'
import type { Value } from '../tree'

/** The math fonts a theme's `mathFont` and an element's `--math-font` name (RND-003). */
export const MATH_FONTS = ['fira', 'stix2', 'newcm'] as const
export type MathFont = (typeof MATH_FONTS)[number]
export const isMathFont = (value: unknown): value is MathFont =>
  (MATH_FONTS as readonly unknown[]).includes(value)
export function themeMathFont(value: unknown): { font?: MathFont; problems: string[] } {
  if (isMathFont(value)) return { font: value, problems: [] }
  return { problems: ['mathFont must be fira, stix2 or newcm'] }
}

/** Validate theme tag declarations without treating a layout slot as a tag. */
export function themeTags(value: unknown): { tags: KomaTagDeclarations; problems: string[] } {
  const tags: Record<string, { extends: string }> = Object.create(null)
  const problems: string[] = []
  if (!(value instanceof Map)) return { tags, problems: ['tags must be a mapping'] }
  for (const [name, definition] of value) {
    // A theme tag is a valid custom element name, so it has a hyphen (LANG-007). The theme's
    // source stays as written; a deck that uses the name reads it as an unknown tag.
    if (typeof name === 'string' && builtinKomaTag(name)) {
      problems.push(`tag ${name} is built in and cannot be declared again`)
      continue
    }
    if (typeof name !== 'string' || !isCustomKomaTagName(name)) {
      problems.push(
        `invalid tag name ${String(name)}: a theme tag is a custom element name: lowercase, with a hyphen, not reserved (my-card)`,
      )
      continue
    }
    const base = definition instanceof Map ? definition.get('extends') : undefined
    if (
      !(definition instanceof Map) ||
      definition.size !== 1 ||
      typeof base !== 'string' ||
      builtinKomaTag(base)?.content !== 'flow'
    ) {
      problems.push(`tag ${name}: expected an extends mapping with a flow tag`)
      continue
    }
    tags[name] = { extends: base }
  }
  return { tags, problems }
}

/** A page style's class (`page.class`, FP-020) or a layout's name (THM-011): what a name map keys. */
const DECLARED_NAME = /^[a-z][a-z0-9-]*$/
/** A box style's class (THM-008), as `theme.json` names one. */
const BOX_STYLE_NAME = /^-?[a-zA-Z_][a-zA-Z0-9_-]*$/

/**
 * A theme's names to show, `key: { name: Words }`: each key a page class (`pageStyles`, FP-020) or
 * a layout (`layoutNames`, UI-011), each value the words shown; anything else is reported, not used.
 */
function themeNameMap(
  key: 'pageStyles' | 'layoutNames' | 'boxStyles',
  noun: string,
  value: unknown,
  pattern = DECLARED_NAME,
): { names: Record<string, string>; problems: string[] } {
  const names: Record<string, string> = Object.create(null)
  if (!(value instanceof Map)) return { names, problems: [`${key} must be a mapping`] }
  const problems: string[] = []
  for (const [name, label] of value) {
    if (typeof name !== 'string' || !pattern.test(name))
      problems.push(`${key}: invalid ${noun} ${String(name)}`)
    else if (typeof label !== 'string' || label.trim() === '')
      problems.push(`${key}: ${name} needs a name to show`)
    else names[name] = label.trim()
  }
  return { names, problems }
}

/** The names a theme shows for its page styles (FP-020): `pageStyles: { dark: Dark }`. */
export function themePageStyles(value: unknown): {
  styles: Record<string, string>
  problems: string[]
} {
  const read = themeNameMap('pageStyles', 'page class', value)
  return { styles: read.names, problems: read.problems }
}

/** The names a theme shows for its layouts (UI-011): `layoutNames: { two-column: Two columns }`. */
export function themeLayoutNames(value: unknown): {
  names: Record<string, string>
  problems: string[]
} {
  return themeNameMap('layoutNames', 'layout', value)
}

/**
 * The names a theme document shows for its box styles (THM-008, THM-025): `boxStyles: { quote:
 * Quote }`, class name to display name, as `theme.json` declares them for a folder theme.
 */
export function themeBoxStyles(value: unknown): {
  styles: { name: string; label: string }[]
  problems: string[]
} {
  const read = themeNameMap('boxStyles', 'class', value, BOX_STYLE_NAME)
  return {
    styles: Object.entries(read.names).map(([name, label]) => ({ name, label })),
    problems: read.problems,
  }
}

/**
 * A sample element's frame in percent of the page (THM-011), or why it cannot be one. Percent
 * and px are accepted; a zero x or y may be written without a unit.
 */
export function themeFrame(
  values: readonly (Value | undefined)[],
  page: { width: number; height: number },
): readonly [number, number, number, number] | string {
  const frame = values.map((value, index) => {
    if (!value) return undefined
    if (value.type === 'number' && value.n === 0 && index < 2) return 0
    if (value.type !== 'length' || (value.unit !== '%' && value.unit !== 'px')) return undefined
    if (!Number.isFinite(value.n) || (index >= 2 && value.n <= 0)) return undefined
    if (value.unit === '%') return value.n
    const dimension = index % 2 === 0 ? page.width : page.height
    return Number.isFinite(dimension) && dimension > 0 ? (value.n / dimension) * 100 : undefined
  })
  if (frame.some((value) => value === undefined)) return 'x, y, w and h need valid % or px values'
  return frame as [number, number, number, number]
}
