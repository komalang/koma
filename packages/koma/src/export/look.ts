/**
 * The look of what is exported to PowerPoint, read from how it is drawn
 * (EXP-002): colours as PowerPoint writes them, the face text is set in,
 * and a box's fill, line and outline.
 */

import { type Rgb, WHITE } from '../core/lang/css/role-colours'
import {
  drawnTextFontWeight,
  numericFontWeight,
  officeTextFontName,
  TEXT_FONT_FAMILIES,
  type TextFontRole,
} from '../core/model/text-font-roles'
import { alignOf } from '../render/fit'
import { browserColour, colourChannels } from '../render/styles/role-colours'

/** A drawn colour as six hex digits, a see-through one over white, or undefined when it is not seen. */
export function hexOf(css: string, paper: Rgb = WHITE): string | undefined {
  const text = css.trim()
  let parts: number[] | undefined
  let alpha = 1
  const rgb = /^rgba?\(([^)]*)\)$/.exec(text)
  const srgb = /^color\(srgb\s+([^)]*)\)$/.exec(text)
  if (rgb?.[1]) {
    const values = rgb[1]
      .split(/[\s,/]+/)
      .filter(Boolean)
      .map(Number)
    parts = values.slice(0, 3)
    if (values[3] !== undefined) alpha = values[3]
  } else if (srgb?.[1]) {
    const [color = '', a] = srgb[1].split('/')
    parts = color
      .trim()
      .split(/\s+/)
      .map((value) => Number(value) * 255)
    if (a !== undefined) alpha = Number(a)
  }
  if (alpha === 0) return undefined
  const values = parts
    ? colourChannels(text, paper)
    : typeof document !== 'undefined'
      ? browserColour(text, document, paper)
      : undefined
  return values
    ? [...values]
        .map((value) =>
          Math.round(Math.min(255, Math.max(0, value)))
            .toString(16)
            .padStart(2, '0'),
        )
        .join('')
        .toUpperCase()
    : undefined
}

/** Families that name no face PowerPoint has; the next one named is used. */
const GENERIC = new Set([
  'system-ui',
  '-apple-system',
  'blinkmacsystemfont',
  'ui-sans-serif',
  'ui-serif',
  'ui-monospace',
  'sans-serif',
  'serif',
  'monospace',
])

/** The faces PowerPoint is given for a list that names only generic ones, as the system font. */
const STAND_INS: Record<string, string> = { serif: 'Georgia', 'ui-serif': 'Georgia' }

/** The first face of a font list that PowerPoint can name, or one that stands in for the rest. */
export function faceOf(fontFamily: string): string | undefined {
  const names = fontFamily
    .split(',')
    .map((name) => name.trim().replace(/^["']|["']$/g, ''))
    .filter((name) => name !== '')
  // In the default system stack, Hiragino Sans supplies Japanese glyphs only.
  // Keep the Latin system stand-in; a leading, explicitly chosen Hiragino still wins.
  const named = names.find(
    (name, index) =>
      !GENERIC.has(name.toLowerCase()) &&
      !(
        index > 0 &&
        names[0]?.toLowerCase() === 'system-ui' &&
        name.toLowerCase() === 'hiragino sans'
      ),
  )
  if (named) return named
  const first = names[0]?.toLowerCase()
  if (!first || first.includes('mono')) return undefined
  return STAND_INS[first] ?? 'Helvetica Neue'
}

/**
 * Whether text is drawn bold, and the face PowerPoint names when the drawn weight is a face of its
 * own there (THM-015): a bundled family draws a weight it has no face for in the nearest face, so
 * `600` in sans is Medium, not bold, and `600` in serif is Bold. Medium is named
 * "Noto Sans CJK JP Medium"; a computer without it follows the usual font rules.
 */
export function weightOf(fontFamily: string, fontWeight: string): { bold: boolean; face?: string } {
  const requested = numericFontWeight(fontWeight)
  if (requested === undefined) return { bold: false }
  const face = faceOf(fontFamily)?.toLowerCase()
  const role = (Object.keys(TEXT_FONT_FAMILIES) as TextFontRole[]).find(
    (candidate) => TEXT_FONT_FAMILIES[candidate].toLowerCase() === face,
  )
  if (!role) return { bold: requested >= 600 }
  const drawn = drawnTextFontWeight(role, requested)
  const named = officeTextFontName(role, drawn)
  return { bold: drawn >= 600, ...(named !== TEXT_FONT_FAMILIES[role] ? { face: named } : {}) }
}

/**
 * A callout's marker, drawn in a column of its own beside its text (LANG-028), as the slide's CSS
 * does. Only a callout with a marker carries `data-marker`.
 */
export const MARKER_COLUMN = ':is(.box, .koma)[data-marker]'

/** A callout, whose explicit vertical alignment may hold its text in the middle or at its foot. */
const CALLOUT = ':is(.box, .koma)[data-tag="callout"]'

/** A box's marker drawn in its own column: the character, where it is in the box and its type. */
interface BoxMarker {
  text: string
  /** From the box's top left, in logical pixels. */
  x: number
  y: number
  w: number
  h: number
  fontSize: number
  color?: string
  /** A text marker is bold. */
  bold?: boolean
  /** A tag's fill and its corner, in logical pixels. */
  fill?: string
  radius?: number
}

/**
 * A drop shadow as PowerPoint draws one: its colour and opacity, its blur, and how far and at
 * what angle it falls, in logical pixels and degrees clockwise from the right.
 */
export interface BoxShadow {
  color: string
  opacity: number
  blur: number
  offset: number
  angle: number
}

/**
 * A computed `box-shadow` as the one outer shadow PowerPoint gives a shape, or undefined when it
 * is not one: several layers, an inset or spread shadow, or one with no blur or no offset (which
 * the writer cannot express exactly). A card's shadow is one (THM-008).
 */
export function shadowOf(css: string): BoxShadow | undefined {
  const layer =
    /^(rgba?\([^)]*\))\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+([\d.]+)px(?:\s+(-?[\d.]+)px)?$/.exec(
      css.trim(),
    )
  if (!layer) return undefined
  const [, colour = '', x = '', y = '', blur = '', spread = '0'] = layer
  const values = /^rgba?\(([^)]*)\)$/
    .exec(colour)?.[1]
    ?.split(/[\s,/]+/)
    .filter(Boolean)
    .map(Number)
  if (!values || values.length < 3 || values.some(Number.isNaN)) return undefined
  const opacity = values[3] ?? 1
  const dx = Number(x)
  const dy = Number(y)
  const offset = Math.hypot(dx, dy)
  if (Number(spread) !== 0 || Number(blur) <= 0 || offset <= 0 || opacity <= 0) return undefined
  const color = values
    .slice(0, 3)
    .map((value) => Math.round(value).toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()
  const angle = ((((Math.atan2(dy, dx) * 180) / Math.PI) % 360) + 360) % 360
  return { color, opacity, blur: Number(blur), offset, angle }
}

/** Boxes whose shadow a look has carried to PowerPoint, so none is dropped unseen. */
export const carriedShadows = new WeakSet<Element>()

/**
 * A box's look in PowerPoint: its fill, its line all round, a bar down its left or the lines on
 * some of its sides, and its outline.
 */
export interface BoxLook {
  fill?: string
  /** Its fill's alpha when the fill is see-through, from 0 to 1; opaque when absent. */
  fillAlpha?: number
  line?: { color: string; width: number }
  bar?: { color: string; width: number }
  /**
   * The lines on its sides when they are not one line all round nor a bar down its left: each
   * side's own line, along the inside of that edge, as the page draws it (LANG-004).
   */
  sides?: { side: BoxSide; color: string; width: number }[]
  shape?: 'ellipse' | 'round'
  /** For a round shape: its corners' radius as drawn, in logical pixels. */
  radius?: number
  /** How far its text is set in from its left and right edges, in logical pixels. */
  inset?: { left: number; right: number }
  /** Its marker, in the column left of its text (THM-008). */
  marker?: BoxMarker
  /**
   * Its text held in its middle, as a callout's is (LANG-028), or at its foot (`end`), as a box's
   * `align-content` says: the room above and below it (border and padding), and where its first
   * block's top is drawn, in logical pixels.
   */
  middle?: { top: number; bottom: number; content: number; end?: true }
  /** Its drop shadow, as a card has (THM-008). */
  shadow?: BoxShadow
}

/** A side of a box's frame. */
type BoxSide = 'top' | 'right' | 'bottom' | 'left'

const SIDE_NAMES: readonly BoxSide[] = ['top', 'right', 'bottom', 'left']

/** Where a drawn colour's alpha is written: after a fourth `rgba()` value or a slash. */
const ALPHA = /(?:^rgba\([^)]*,|\/)\s*([\d.]+)(%?)\s*\)$/u

/** A drawn colour's own alpha, from 0 to 1; 1 when it writes none. */
function colourAlpha(css: string): number {
  const alpha = ALPHA.exec(css.trim())
  return alpha ? Number(alpha[1]) / (alpha[2] ? 100 : 1) : 1
}

/** Whether a drawn colour hides what is under it. */
export function opaque(css: string): boolean {
  return colourAlpha(css) >= 1 && hexOf(css) !== undefined
}

/**
 * A drawn fill as PowerPoint can draw it: its colour as six hex digits and, when it is
 * see-through, its own alpha, so the fill shows what lies under it there as on the page; or
 * undefined when it is not seen.
 */
export function fillOf(css: string, paper?: Rgb): { color: string; alpha?: number } | undefined {
  const alpha = colourAlpha(css)
  if (!(alpha > 0)) return undefined
  if (alpha >= 1) {
    const color = hexOf(css, paper)
    return color ? { color } : undefined
  }
  // The colour itself is the one written without its alpha.
  const color = hexOf(css.trim().replace(/(?:,|\/)\s*[\d.]+%?\s*\)$/u, ')'), paper)
  return color ? { color, alpha } : undefined
}

/** How `box` is drawn, as a PowerPoint shape can draw it. */
export function boxLookOf(box: HTMLElement): BoxLook {
  const style = getComputedStyle(box)
  const look: BoxLook = {}
  const slide = box.closest<HTMLElement>('.slide')
  const paper = slide
    ? colourChannels(slide.style.getPropertyValue('--_koma-role-paper'))
    : undefined
  const fill = fillOf(style.backgroundColor, paper)
  if (fill) {
    look.fill = fill.color
    if (fill.alpha !== undefined) look.fillAlpha = fill.alpha
  }
  // A shadow falls from the shape's fill, so only a filled box carries one.
  const shadow = fill && opaque(style.backgroundColor) ? shadowOf(style.boxShadow) : undefined
  if (shadow) {
    look.shadow = shadow
    carriedShadows.add(box)
  }
  const side = (name: 'Top' | 'Right' | 'Bottom' | 'Left') => ({
    width:
      style[`border${name}Style`] === 'none' ? 0 : Number.parseFloat(style[`border${name}Width`]),
    color: hexOf(style[`border${name}Color`], paper),
  })
  const [top, right, bottom, left] = (['Top', 'Right', 'Bottom', 'Left'] as const).map(side)
  if (top && right && bottom && left) {
    const all = [top, right, bottom, left]
    if (
      left.width > 0 &&
      left.color &&
      all.every((s) => s.width === left.width && s.color === left.color)
    )
      look.line = { color: left.color, width: left.width }
    else if (left.width > 0 && left.color && [top, right, bottom].every((s) => s.width === 0))
      look.bar = { color: left.color, width: left.width }
    else {
      // A line on some sides only, or sides unlike each other (LANG-004): each as drawn.
      const sides = SIDE_NAMES.flatMap((name, index) => {
        const drawn = all[index]
        return drawn && drawn.width > 0 && drawn.color
          ? [{ side: name, color: drawn.color, width: drawn.width }]
          : []
      })
      if (sides.length > 0) look.sides = sides
    }
  }
  // PowerPoint's rounded rectangle and ellipse hold the text rectangle inside their outline
  // themselves, so a shape's text box is set in by its padding alone (LANG-041).
  const [across = 0, down = 0] = (box.dataset.shapeInset ?? '').split(' ').map(Number)
  const inset = {
    left: Number.parseFloat(style.paddingLeft) - across + (left?.width ?? 0),
    right: Number.parseFloat(style.paddingRight) - across + (right?.width ?? 0),
  }
  if (inset.left > 0 || inset.right > 0) look.inset = inset
  const above = Number.parseFloat(style.paddingTop) - down + (top?.width ?? 0)
  // Where the text starts: under the padding, or lower when an explicit alignment holds it in its
  // middle or at its foot (LANG-028, FP-004).
  let content = above
  const align = alignOf(style.alignContent)
  if (box.matches(CALLOUT) ? align === 'center' || align === 'end' : align && holdsTextOnly(box)) {
    content = contentTopOf(box) ?? above
    look.middle = {
      top: above,
      bottom: Number.parseFloat(style.paddingBottom) - down + (bottom?.width ?? 0),
      content,
      ...(align === 'end' ? { end: true as const } : {}),
    }
  }
  const marker = box.matches(MARKER_COLUMN) ? markerOf(box) : undefined
  if (marker) {
    const drawn = getComputedStyle(box, '::before')
    const fontSize = Number.parseFloat(drawn.fontSize)
    const width = Number.parseFloat(drawn.width)
    const color = hexOf(drawn.color)
    const fill = hexOf(drawn.backgroundColor)
    const radius = Number.parseFloat(drawn.borderTopLeftRadius) || 0
    // It hangs a column's width left of where the text starts: its own width, then the gap.
    const column = Math.abs(Number.parseFloat(drawn.marginLeft) || 0) || width
    look.marker = {
      text: marker,
      x: inset.left - column,
      y: content + (Number.parseFloat(drawn.marginTop) || 0),
      w: width,
      h: Number.parseFloat(drawn.lineHeight) || fontSize * 1.15,
      fontSize,
      ...(color ? { color } : {}),
      ...(Number.parseFloat(drawn.fontWeight) >= 600 ? { bold: true } : {}),
      ...(fill ? { fill, radius } : {}),
    }
  }
  // A shape's corners are set on it once it is laid out (LANG-041), as one radius.
  const corner =
    (box.classList.contains('shape') && box.style.borderRadius) || style.borderTopLeftRadius
  if (box.classList.contains('shape-ellipse')) look.shape = 'ellipse'
  else if (Number.parseFloat(corner) > 0) {
    look.shape = 'round'
    const [drawn = ''] = corner.split(/\s+/)
    const shorter = Math.min(box.offsetWidth, box.offsetHeight)
    look.radius = drawn.endsWith('%')
      ? (Number.parseFloat(drawn) / 100) * shorter
      : Number.parseFloat(drawn)
  }
  return look
}

/**
 * What else PowerPoint draws apart from a box's text: pictures, formulas, tables, code, rules,
 * and the regions of a split, whose places are measured, so a box holding one keeps its text
 * where it is drawn rather than in its middle.
 */
const DRAWN_APART =
  'img, svg, .diagram, .math-display, table, pre, hr, figure, .koma-split, .koma[data-tag]'

/** A free box of text alone, whose `align-content` PowerPoint can hold as its text box's anchor. */
const holdsTextOnly = (box: HTMLElement) =>
  box.matches('.box:not([data-tag="figure"], [data-tag="table"])') &&
  !box.querySelector(DRAWN_APART)

/**
 * How far below `box`'s top its content starts, as laid out (before any turn): the top of its
 * first block's margin, or undefined when it holds no block to measure from.
 */
function contentTopOf(box: HTMLElement): number | undefined {
  const first = box.firstElementChild
  if (!(first instanceof HTMLElement)) return undefined
  const margin = Number.parseFloat(getComputedStyle(first).marginTop) || 0
  if (first.offsetParent === box) return first.offsetTop + box.clientTop - margin
  if (first.offsetParent === box.offsetParent) return first.offsetTop - box.offsetTop - margin
  return undefined
}

/** The marker a box draws before its text, read from its `::before`, or undefined. */
export function markerOf(element: Element): string | undefined {
  const content = getComputedStyle(element, '::before').content
  const symbol = /^"(.*)"$/su.exec(content)?.[1]
  return symbol ? symbol.replace(/\\(.)/gu, '$1') : undefined
}

/** Whether a `background-size` value hides its lower band vertically (height <= 0). */
function zeroBandHeight(element: Element): boolean {
  const height = getComputedStyle(element).backgroundSize.trim().split(/\s+/u)[1]
  if (!height || height === 'auto') return false
  const parsed = Number.parseFloat(height)
  return Number.isFinite(parsed) && parsed <= 0
}

/** Resolve a computed marker band colour to sRGB hex, or null when transparent. */
function bandColorHex(element: Element, color: string): string | null | undefined {
  if (/^(?:rgba\([^)]*,\s*0\)|color\([^)]*\/\s*0\))$/.test(color)) return null
  const hex = hexOf(color)
  if (hex) return hex
  // PowerPoint uses sRGB; let the browser convert a computed wide-gamut color.
  const pixel = element.ownerDocument.createElement('canvas')
  pixel.width = pixel.height = 1
  const context = pixel.getContext('2d')
  if (!context || !CSS.supports('color', color)) return undefined
  context.fillStyle = color
  context.fillRect(0, 0, 1, 1)
  const [r, g, b, alpha] = context.getImageData(0, 0, 1, 1).data
  return hexOf(`rgba(${r}, ${g}, ${b}, ${(alpha ?? 0) / 255})`) ?? null
}

/** The drawn band color, null for a hidden band, or undefined for other backgrounds. */
export function markerBandColor(element: Element, background: string): string | null | undefined {
  const isMark = element.matches('mark')
  const isMarkClass = !isMark && element.matches('.koma-span[data-koma-classes~="mark"]')
  if (!isMark && !isMarkClass) return undefined
  // Single-colour gradient sized with `background-size` (AGE-1553, THM-018).
  const solid = /^linear-gradient\(([a-z][a-z0-9-]*\([^)]*\)),\s*\1\)$/.exec(background)
  if (solid?.[1]) return zeroBandHeight(element) ? null : bandColorHex(element, solid[1])
  if (isMark) {
    // Legacy `to top` two-stop gradient kept for custom themes overriding `background-image`.
    const band =
      /^linear-gradient\(to top,\s*([a-z][a-z0-9-]*\([^)]*\)) 0%,\s*\1 (-?[\d.]+%),\s*rgba\(0,\s*0,\s*0,\s*0\) \2\)$/.exec(
        background,
      )
    const color = band?.[1]
    if (!color) return undefined
    if (Number.parseFloat(band?.[2] ?? '') <= 0) return null
    return bandColorHex(element, color)
  }
  const stops =
    /^linear-gradient\(rgba\(0,\s*0,\s*0,\s*0\) 60%,\s*((?:rgba?|color)\([^)]*\)) 60%\)$/.exec(
      background,
    )
  return stops?.[1] ? bandColorHex(element, stops[1]) : undefined
}
