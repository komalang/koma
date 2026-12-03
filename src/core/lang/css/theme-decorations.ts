/**
 * A theme's decorations (THM-016): on a layout page of `theme.koma`, the elements that name no
 * frame (plain boxes, shapes, lines, pictures) are drawn behind every page of that layout. They
 * go with the theme's layouts, under a key no layout can be named, as the Koma text each layout's
 * decorations are written in.
 */
export const THEME_DECORATIONS = '@decorations'

/** The Koma text of a layout's decorations, by layout name. */
export type ThemeDecorations = Readonly<Record<string, string>>

/** The decorations a theme's layouts carry, none when there are none. */
export function themeDecorationsOf(layouts: unknown): ThemeDecorations {
  const value =
    layouts && typeof layouts === 'object' && Object.hasOwn(layouts, THEME_DECORATIONS)
      ? (layouts as Record<string, unknown>)[THEME_DECORATIONS]
      : undefined
  if (!value || typeof value !== 'object') return {}
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string',
    ),
  )
}
