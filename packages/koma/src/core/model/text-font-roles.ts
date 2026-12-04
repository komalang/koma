/** Local body fonts (THM-001), by role. Math has its own independent renderer/font contract. */
export const TEXT_FONT_FAMILIES = {
  sans: 'Noto Sans CJK JP',
  serif: 'Noto Serif CJK JP',
  mono: 'Noto Sans Mono CJK JP',
} as const

export type TextFontRole = keyof typeof TEXT_FONT_FAMILIES

/**
 * The text fonts the `koma` command carries (ADR language-boundary): the default sans and mono.
 * The serif face stays with KomaDocs; a deck that names it uses the computer's copy, or is told
 * it is missing (THM-013).
 */
export const SHIPPED_TEXT_FONT_ROLES: readonly TextFontRole[] = ['sans', 'mono']

/** A bundled text face file the `koma` command does not carry, e.g. `/fonts/cjk/serif-400.woff2`. */
export function unshippedTextFont(path: string): boolean {
  const role = /(?:^|\/)fonts\/cjk\/([a-z]+)-\d+\.woff2$/.exec(path)?.[1]
  return role !== undefined && !(SHIPPED_TEXT_FONT_ROLES as readonly string[]).includes(role)
}

/**
 * The weights each bundled family has a face for (THM-015). Sans has a Medium face; serif and
 * mono have Regular and Bold only. A weight between is drawn with a face below.
 */
export const TEXT_FONT_WEIGHTS: Readonly<Record<TextFontRole, readonly number[]>> = {
  sans: [400, 500, 700],
  serif: [400, 700],
  mono: [400, 700],
}

/**
 * The weights each face answers as its own, as its `@font-face` declares them. The Medium face
 * also answers 600, so an element written `font-weight: 600` (the former "Semibold") draws in
 * Medium rather than Bold (THM-015).
 */
export function textFontWeightRange(role: TextFontRole, weight: number): readonly [number, number] {
  return role === 'sans' && weight === 500 ? [500, 600] : [weight, weight]
}

/** A CSS `font-weight` as a number: `normal` 400, `bold` 700, a number as written. */
export function numericFontWeight(value: string | number): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined
  const word = value.trim().toLowerCase()
  if (word === 'normal') return 400
  if (word === 'bold') return 700
  const number = Number(word)
  return word !== '' && Number.isFinite(number) && number >= 1 && number <= 1000
    ? number
    : undefined
}

/**
 * The face weight a requested weight is drawn with in `role`, by the CSS font matching rules
 * (CSS Fonts 4, §5.2) over the faces {@link TEXT_FONT_WEIGHTS} declares (THM-015).
 */
export function drawnTextFontWeight(role: TextFontRole, requested: number): number {
  const faces = TEXT_FONT_WEIGHTS[role].map((weight) => ({
    weight,
    range: textFontWeightRange(role, weight),
  }))
  const inside = faces.find(({ range }) => range[0] <= requested && requested <= range[1])
  if (inside) return inside.weight
  const above = (limit = Number.POSITIVE_INFINITY) =>
    faces
      .filter(({ range }) => range[0] > requested && range[0] <= limit)
      .sort((a, b) => a.range[0] - b.range[0])[0]?.weight
  const below = () =>
    faces.filter(({ range }) => range[1] < requested).sort((a, b) => b.range[1] - a.range[1])[0]
      ?.weight
  const first =
    requested >= 400 && requested <= 500
      ? (above(500) ?? below() ?? above())
      : requested < 400
        ? (below() ?? above())
        : (above() ?? below())
  return first ?? 400
}

/**
 * The name PowerPoint knows a drawn face by: Medium is a family of its own there (THM-015).
 * Regular and Bold keep the family name, Bold being the bold style of it.
 */
export function officeTextFontName(role: TextFontRole, weight: number): string {
  return role === 'sans' && weight === 500
    ? `${TEXT_FONT_FAMILIES.sans} Medium`
    : TEXT_FONT_FAMILIES[role]
}
