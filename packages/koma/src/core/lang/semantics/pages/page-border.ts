import { readElementStyle } from '../../css/element-style'

/** A side of the page, in CSS order. */
const SIDES = ['top', 'right', 'bottom', 'left'] as const

/**
 * The declarations that draw a line along the page's edges (PAGE-008): `border` and each side's
 * `border-<side>`, with their width, colour and style alone. A page takes them from the deck's or
 * theme's `page { … }`, a layout's `@layout name { page { … } }` and its own `style:` setting.
 */
export const PAGE_BORDER_PROPERTIES: ReadonlySet<string> = new Set([
  'border',
  'border-width',
  'border-color',
  'border-style',
  ...SIDES.flatMap((side) => [
    `border-${side}`,
    `border-${side}-width`,
    `border-${side}-color`,
    `border-${side}-style`,
  ]),
])

/** Whether `property` (any case) draws a line along the page's edges (PAGE-008). */
export const pageBorderProperty = (property: string) =>
  PAGE_BORDER_PROPERTIES.has(property.toLowerCase())

/**
 * A page's own `style:` setting (PAGE-008): its safe border declarations, and what it cannot take.
 * Only the line along the page's edges is a page's own look; the rest of a page's look is the
 * deck's CSS, chosen with `class` (LANG-020).
 */
export function readPageStyle(source: string): { css: string; problems: string[] } {
  return readElementStyle(source, undefined, PAGE_BORDER_PROPERTIES, 'page')
}
