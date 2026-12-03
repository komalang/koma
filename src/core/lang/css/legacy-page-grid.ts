/**
 * A grid written on `page` (THM-023): the former way to lay out a layout's frames, measured
 * against the whole page. The grid is now the body's, `page-body`, inside the page's padding and
 * above its footer band, so such declarations are left out and said as `legacy-page-grid`.
 *
 * `koma format --write` rewrites each one for the body (`format/page-grid-migration.ts`).
 */
import * as css from 'css-tree'
import type { Finding } from '../core'
import { parseKomaCss } from './css-syntax'
import { cssSourceOffset, type DeckCss } from './deck-css'

/** Declarations that would lay the page itself out as a grid. */
export const PAGE_GRID = new Set([
  'display',
  'grid',
  'grid-template',
  'grid-template-rows',
  'grid-template-columns',
  'grid-template-areas',
  'grid-auto-rows',
  'grid-auto-columns',
  'grid-auto-flow',
  'row-gap',
])

/** A rule in a sheet that writes a grid on `page`, with where it is and its layout's name. */
export interface LegacyPageGrid {
  /** The `@layout` it is written in, if any. */
  layout?: string
  /** The grid properties it writes, in order. */
  properties: string[]
  from: number
  to: number
}

export const isPage = (rule: css.Rule) => css.generate(rule.prelude).trim() === 'page'
const property = (node: css.CssNode) =>
  node.type === 'Declaration' ? node.property.toLowerCase() : undefined

export function parse(sheet: string): css.CssNode | undefined {
  try {
    return parseKomaCss(sheet, { positions: true, parseValue: false, parseCustomProperty: false })
  } catch {
    return undefined
  }
}

/** The rules of `sheet` that write a grid on `page`. */
export function legacyPageGrids(sheet: string): LegacyPageGrid[] {
  const tree = parse(sheet)
  if (!tree) return []
  const found: LegacyPageGrid[] = []
  css.walk(tree, {
    visit: 'Rule',
    enter(rule) {
      if (!isPage(rule) || !rule.loc) return
      const properties = rule.block.children.toArray().flatMap((child) => {
        const name = property(child)
        return name && PAGE_GRID.has(name) ? [name] : []
      })
      if (!properties.length) return
      const at = this.atrule
      const layout =
        at && css.ident.decode(at.name).toLowerCase() === 'layout' && at.prelude
          ? css.generate(at.prelude).trim()
          : undefined
      found.push({
        ...(layout ? { layout } : {}),
        properties,
        from: rule.loc.start.offset,
        to: rule.loc.end.offset,
      })
    },
  })
  return found
}

/**
 * Each grid the deck's own CSS writes on `page`, at its rule; with `files`, each one in a CSS file
 * it names that `files` holds, on its `css:` line.
 */
export function legacyPageGridFindings(
  source: string,
  deckCss: DeckCss,
  files?: ReadonlyMap<string, string>,
): Finding[] {
  const lineOf = (offset: number) => source.slice(0, offset).split('\n').length
  return deckCss.pieces.flatMap((piece): Finding[] => {
    if (piece.kind !== 'inline') {
      const text = files?.get(piece.path)
      return text === undefined
        ? []
        : legacyPageGrids(text).map((grid) => ({
            level: 'warning',
            code: 'legacy-page-grid',
            ...(deckCss.line === undefined ? {} : { line: deckCss.line }),
            detail: `${grid.layout ? `@layout ${grid.layout} ` : ''}page { ${grid.properties.join(', ')} } in ${piece.path}`,
          }))
    }
    return legacyPageGrids(piece.css).map((grid) => {
      const from = cssSourceOffset(piece, grid.from)
      const to = cssSourceOffset(piece, grid.to)
      return {
        level: 'warning',
        code: 'legacy-page-grid',
        line: lineOf(from ?? piece.range.from),
        detail: `${grid.layout ? `@layout ${grid.layout} ` : ''}page { ${grid.properties.join(', ')} }`,
        ...(from !== undefined && to !== undefined ? { range: { from, to } } : {}),
      }
    })
  })
}
