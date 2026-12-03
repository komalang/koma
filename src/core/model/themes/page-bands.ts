/**
 * The page's three bands in a theme's or a deck's CSS (THM-023, THM-024): `page-header`,
 * `page-body` and `page-footer` are reserved names, as `page-number` is, that select the bands
 * Koma draws inside every page's padding. Each takes the declarations that fit it; anything else
 * is said and left out. A grid written on `page` itself is the former way to lay out a layout's
 * frames: it is left out, and the reader says `legacy-page-grid` (THM-023).
 */
import * as csstree from 'css-tree'
import {
  type PaddingSide,
  paddingSides,
  pagePaddingProperty,
} from '../../lang/semantics/pages/page-padding'

/** Each band's reserved name and the class Koma draws it with. */
export const PAGE_BANDS: Readonly<Record<string, string>> = {
  'page-header': 'koma-page-header',
  'page-body': 'koma-page-body',
  'page-footer': 'koma-page-footer',
}

/** Whether a selector's tag names a band. */
export const isPageBand = (tag: string | undefined): tag is string =>
  tag !== undefined && Object.hasOwn(PAGE_BANDS, tag)

/** Looks a header and a footer take (PM AGE-1060): lines, ground, room inside and text. */
const LOOK =
  /^(?:color|background(?:-[a-z-]+)?|border(?:-[a-z-]+)?|padding(?:-[a-z-]+)?|font-(?:size|weight|style|family)|line-height|letter-spacing|text-align|opacity)$/

/** The geometry each band takes. */
const GEOMETRY: Readonly<Record<string, RegExp>> = {
  'page-header': /^(?:min|max)-height$/,
  'page-body': /^(?:grid-template-(?:rows|columns)|(?:row-|column-)?gap)$/,
  'page-footer': /^(?:(?:min|max)-height|(?:row-|column-)?gap)$/,
}

/** The custom property the footer's height limits are drawn from (THM-024). */
const FOOTER_LIMITS: Readonly<Record<string, string>> = {
  'min-height': '--koma-footer-min',
  'max-height': '--koma-footer-max',
}

/** The page's height inside its padding, which a band's `%` height is of. */
const INNER_HEIGHT =
  '(var(--page-height,1080px) - var(--page-padding-top) - var(--page-padding-bottom))'

/** `value` with each `%` as that share of `whole`, in one `calc()` where it needs one. */
function sharesOf(value: string, whole: string): string {
  if (!/\d%/.test(value)) return value
  const replaced = value.replace(/(-?(?:\d+\.?\d*|\.\d+))%/g, `${whole} * $1 / 100`)
  return /^(?:calc|min|max|clamp|round)\(/.test(replaced.trim()) ? replaced : `calc(${replaced})`
}

/**
 * A side of the page's padding as the bands are drawn in it (LANG-008): a `%` is of the page's
 * height above and below and of its width at the sides, as it was for the flow it once placed.
 */
const pagePaddingValue = (side: PaddingSide, value: string): string =>
  sharesOf(
    value,
    side === 'top' || side === 'bottom' ? 'var(--page-height,1080px)' : 'var(--page-width,1920px)',
  )

/**
 * Declarations that apply to a band, left in the block; the others are said and left out. A
 * footer's `min-height` and `max-height` become the limits its group reads too, and a `%` height
 * is of the page inside its padding.
 */
export function bandDeclarations(
  block: csstree.Block,
  band: string,
  report: (detail: string, at: csstree.CssNode) => void,
): void {
  block.children.forEach((child, item, list) => {
    if (child.type !== 'Declaration') return
    const property = child.property.toLowerCase()
    if (property.startsWith('--')) return
    const looks = band !== 'page-body' && LOOK.test(property)
    if (!looks && !GEOMETRY[band]?.test(property)) {
      report(`${child.property} does not apply to ${band}`, child)
      list.remove(item)
      return
    }
    const height = band === 'page-body' ? undefined : FOOTER_LIMITS[property]
    if (!height) return
    const value = sharesOf(csstree.generate(child.value), INNER_HEIGHT)
    const name = band === 'page-footer' ? height : property
    list.replace(
      item,
      list.createItem(
        csstree.parse(`${name}:${value}${child.important ? '!important' : ''}`, {
          context: 'declaration',
          parseCustomProperty: true,
        }),
      ),
    )
  })
}

/** Declarations that would lay the page itself out as a grid: the former place of a layout's grid. */
const PAGE_GRID = new Set([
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

/** Whether a declaration on `page` is a former page grid's (THM-023, `legacy-page-grid`). */
export const pageGridDeclaration = (child: csstree.CssNode) =>
  child.type === 'Declaration' && PAGE_GRID.has(child.property.toLowerCase())

/**
 * A page rule's padding is the room around the page's bands (LANG-008, THM-023): each side becomes
 * the custom property the page is drawn with, a `%` of the page's height or width, as
 * `padding-top: 30%` becomes `--page-padding-top: calc(var(--page-height,1080px) * 30 / 100)`. A
 * written bottom is the page number's margin too, so the footer band keeps no more room.
 */
export function pagePaddingDeclarations(block: csstree.Block) {
  block.children.forEach((child, item, list) => {
    if (child.type !== 'Declaration') return
    const sides = paddingSides(child.property, csstree.generate(child.value))
    if (!sides) return
    const important = child.important ? ' !important' : ''
    const declarations = [
      ...sides.map(
        ([side, value]) => `${pagePaddingProperty(side)}:${pagePaddingValue(side, value)}`,
      ),
      ...(sides.some(([side]) => side === 'bottom') ? ['--koma-footer-min:0px'] : []),
    ].map(
      (text) =>
        csstree.parse(`${text}${important}`, {
          context: 'declaration',
          parseCustomProperty: true,
        }) as csstree.Declaration,
    )
    list.replace(item, new csstree.List<csstree.CssNode>().fromArray(declarations))
  })
}
