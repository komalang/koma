/**
 * A theme's layout grids (THM-023): a layout whose body the theme's CSS divides with grid rows
 * (`@layout content { page-body { grid-template-rows: … } title { grid-row: 3; } }`).
 * The frames the CSS gives a `grid-row` there are placed by the grid, unless the deck places or
 * sizes them; every other frame keeps its sample's place. They go with the theme's layouts, under
 * a key no layout can be named.
 */
import * as css from 'css-tree'
import { parseKomaCss } from './css-syntax'

export const THEME_GRID = '@grid'

/** The frames each grid layout places, by layout. */
export type ThemeGrids = Readonly<Record<string, readonly string[]>>

/** The grids a theme's layouts carry, none when there are none. */
export function themeGridsOf(layouts: unknown): ThemeGrids {
  const value =
    layouts && typeof layouts === 'object' && Object.hasOwn(layouts, THEME_GRID)
      ? (layouts as Record<string, unknown>)[THEME_GRID]
      : undefined
  if (!value || typeof value !== 'object') return {}
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, string[]] =>
        Array.isArray(entry[1]) && entry[1].every((slot) => typeof slot === 'string'),
    ),
  )
}

const LAYOUT_NAME = /^[\p{L}_][\p{L}\p{N}_-]*$/u
const FRAME_NAME = /^[a-z][a-z0-9-]*$/

/** The layouts a theme's CSS lays out as a grid, and the frames each places. */
export function readThemeGrids(sheet: string): Record<string, string[]> {
  const grids: Record<string, string[]> = Object.create(null)
  let tree: css.CssNode
  try {
    tree = parseKomaCss(sheet, { parseValue: false, parseCustomProperty: false })
  } catch {
    return grids
  }
  if (tree.type !== 'StyleSheet') return grids
  for (const node of tree.children) {
    if (node.type !== 'Atrule' || css.ident.decode(node.name).toLowerCase() !== 'layout') continue
    const name = node.prelude ? css.generate(node.prelude).trim() : ''
    if (!LAYOUT_NAME.test(name) || !node.block) continue
    let grid = false
    const frames: string[] = []
    for (const rule of node.block.children) {
      if (rule.type !== 'Rule') continue
      const selector = css.generate(rule.prelude).trim()
      const declared = (property: string) =>
        rule.block.children
          .toArray()
          .flatMap((d) =>
            d.type === 'Declaration' && d.property.toLowerCase() === property
              ? [css.generate(d.value).trim().toLowerCase()]
              : [],
          )
      if (selector === 'page-body') {
        if (declared('grid-template-rows').length) grid = true
      } else if (FRAME_NAME.test(selector) && declared('grid-row').length) {
        if (!frames.includes(selector)) frames.push(selector)
      }
    }
    if (grid && frames.length) grids[name] = frames
  }
  return grids
}
