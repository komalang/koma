/**
 * Flow columns (LYT-019, LYT-020, THM-032): the CSS multi-column and fragmentation properties a
 * theme, a document or an element's `style` may write, and which of their values do nothing on a
 * page that never continues on the next one. DOM-free: the drawing reads the columns it lays out
 * from the computed style (`packages/koma/src/render/fit/flow-columns.ts`).
 */
import * as css from 'css-tree'
import { parseKomaCss } from './css-syntax'

/** What makes an element or the page a multi-column container (LYT-019, THM-032). */
export const COLUMN_CONTAINER_PROPERTIES = [
  'columns',
  'column-count',
  'column-width',
  'column-gap',
  'column-rule',
  'column-rule-width',
  'column-rule-style',
  'column-rule-color',
  'column-fill',
] as const

/** What an item in flow columns writes to span them or to stay whole (LYT-020, THM-032). */
const COLUMN_ITEM_PROPERTIES = [
  'column-span',
  'break-inside',
  'break-before',
  'break-after',
] as const

/** Every flow-column property, the container's and the item's. */
export const FLOW_COLUMN_PROPERTIES: ReadonlySet<string> = new Set([
  ...COLUMN_CONTAINER_PROPERTIES,
  ...COLUMN_ITEM_PROPERTIES,
])

/** The values that keep a break within the columns; the rest are about pages (LYT-020). */
const COLUMN_BREAKS: Readonly<Record<string, readonly string[]>> = {
  'break-before': ['auto', 'avoid', 'column', 'avoid-column'],
  'break-after': ['auto', 'avoid', 'column', 'avoid-column'],
  'break-inside': ['auto', 'avoid', 'avoid-column'],
}

const CSS_WIDE = new Set(['inherit', 'initial', 'unset', 'revert', 'revert-layer'])

/**
 * Whether `value`, written for `property`, is a page break: `page`, `left`, `right` and the other
 * page and region values, which do nothing since a page ends at `+++` (LYT-020). A value read
 * from a variable is not known here and is not said.
 */
export function pageBreakValue(property: string, value: string): boolean {
  const allowed = COLUMN_BREAKS[property.toLowerCase()]
  if (!allowed) return false
  const word = value
    .replace(/!\s*important\s*$/iu, '')
    .trim()
    .toLowerCase()
  if (!word || /\bvar\(/u.test(word) || CSS_WIDE.has(word)) return false
  return !allowed.includes(word)
}

/** A page break written in a style sheet, at its declaration's offset in the sheet. */
export interface PageBreakDeclaration {
  property: string
  value: string
  offset: number
}

/** Every page-break value a style sheet writes (LYT-020), in the order written. */
export function pageBreakDeclarations(sheet: string): PageBreakDeclaration[] {
  if (!/\bbreak-(?:before|after|inside)\b/iu.test(sheet)) return []
  let tree: css.CssNode
  try {
    tree = parseKomaCss(sheet, { positions: true, onParseError: () => {} })
  } catch {
    return []
  }
  const found: PageBreakDeclaration[] = []
  css.walk(tree, {
    visit: 'Declaration',
    enter(node) {
      const property = node.property.toLowerCase()
      const value = css.generate(node.value)
      if (pageBreakValue(property, value))
        found.push({ property, value: value.trim(), offset: node.loc?.start.offset ?? 0 })
    },
  })
  return found
}

/**
 * Whether a column count and width, as the computed style gives them, lay a flow out in more
 * than one column (LYT-019): a count above 1, or a width, which makes as many as fit.
 */
export function multiColumn(count: string, width: string): boolean {
  const n = Number.parseFloat(count)
  if (Number.isFinite(n) && n > 1) return true
  const w = width.trim().toLowerCase()
  return w !== '' && w !== 'auto' && w !== 'normal' && Number.parseFloat(w) > 0
}

/** The page breaks an element's `style` writes, each as `bad-value` says it (LYT-020). */
export function pageBreakProblems(style: string): string[] {
  if (!/\bbreak-(?:before|after|inside)\b/iu.test(style)) return []
  return pageBreakDeclarations(`x{${style}}`).map(
    ({ property, value }) => `Page break in element style: ${property}: ${value}`,
  )
}
