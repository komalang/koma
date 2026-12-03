/**
 * A shape's outline and the rectangle its text goes in (LANG-041). The outline is the shape's own
 * border, rounded by its `radius` (a rectangle) or all the way round (an ellipse); a theme's or a
 * deck's `border-radius` never shapes it. Its text sits in the rectangle inside the outline: for a
 * rectangle, r × (1 − 1/√2) in from each side, where it touches the corner arcs at 45°; for an
 * ellipse, the rectangle inscribed in it with its proportions. That rectangle is the box's content
 * rectangle less its `padding`, so it is added to the padding once the shape is laid out: a
 * `radius` in % of the shorter side and an ellipse's height grown to fit its text are only known
 * then. PowerPoint's `roundRect` and `ellipse` hold the same text rectangle, so the export writes
 * the padding alone (`data-shape-inset` says how much was added).
 */
import { shapeRadiusOf, shapeTypeOf } from '../core/lang/semantics/elements/shape'
import { attr, type Node } from '../core/lang/tree'

/** How far in a rectangle's text goes, as a share of its radius; an ellipse's, of its size. */
const INSET = 1 - Math.SQRT1_2

/** The declarations of a shape's `style` drawn otherwise: its corners are `radius` (LANG-041). */
export const SHAPE_CORNER = 'border-radius'

/**
 * The outline a shape is drawn with, before it is laid out: its corners. A radius in % of the
 * shorter side is set once the shape is laid out (`placeShapeText`).
 */
export function shapeOutlineCss(k: Node): string {
  const type = shapeTypeOf(k)
  if (!type) return ''
  if (type === 'ellipse') return 'border-radius:50%!important'
  const radius = shapeRadiusOf(k)
  return radius?.unit === 'px'
    ? `border-radius:${radius.n}px!important`
    : 'border-radius:0!important'
}

/**
 * The marks the page reads to place a shape's text: its radius as written, and that its height
 * follows its text (no `h`).
 */
export function shapeMarks(k: Node): string {
  if (!shapeTypeOf(k)) return ''
  const radius = shapeRadiusOf(k)
  const h = attr(k, 'h')
  return [
    radius ? ` data-radius="${radius.n}${radius.unit}"` : '',
    h?.type === 'length' && h.n > 0 ? '' : ' data-shape-fit',
  ].join('')
}

const SIDES = ['top', 'right', 'bottom', 'left'] as const
type Declaration = { value: string; priority: string }
/** What each shape had written in the declarations placing its text set, to put back. */
const written = new WeakMap<HTMLElement, Map<string, Declaration>>()

function set(element: HTMLElement, name: string, value: string) {
  let before = written.get(element)
  if (!before) {
    before = new Map()
    written.set(element, before)
  }
  if (!before.has(name))
    before.set(name, {
      value: element.style.getPropertyValue(name),
      priority: element.style.getPropertyPriority(name),
    })
  element.style.setProperty(name, value, 'important')
}

/** Puts back what placing the text set, so the shape is measured as written. */
function putBack(element: HTMLElement) {
  const before = written.get(element)
  written.delete(element)
  delete element.dataset.shapeInset
  if (!before) return
  for (const [name, { value, priority }] of before)
    if (value) element.style.setProperty(name, value, priority)
    else element.style.removeProperty(name)
}

const px = (value: string) => Number.parseFloat(value) || 0
const round = (value: number) => Math.round(value * 100) / 100

/** The declarations placing a shape's text sets, which a copy of it carries (HTML export). */
export const SHAPE_PLACED = [...SIDES.map((side) => `padding-${side}`), 'border-radius'] as const

/** Places the text of every shape under the roots in the rectangle inside its outline. */
export function placeShapeText(roots: readonly ParentNode[]) {
  for (const root of roots)
    for (const element of root.querySelectorAll<HTMLElement>('.slide .koma.shape')) {
      putBack(element)
      // A shape that is not laid out, as in a hidden pane, has nothing to measure.
      const width = element.offsetWidth
      const height = element.offsetHeight
      if (!width || !height) continue
      const style = getComputedStyle(element)
      const border = SIDES.map((side) => px(style.getPropertyValue(`border-${side}-width`)))
      const padding = SIDES.map((side) => px(style.getPropertyValue(`padding-${side}`)))
      const [bt = 0, br = 0, bb = 0, bl = 0] = border
      const [pt = 0, pr = 0, pb = 0, pl = 0] = padding
      const insideWidth = width - bl - br
      const insideHeight = height - bt - bb
      let across = 0
      let down = 0
      if (element.classList.contains('shape-ellipse')) {
        across = (insideWidth * INSET) / 2
        if (element.dataset.shapeFit === undefined) down = (insideHeight * INSET) / 2
        else {
          set(element, 'padding-left', `${round(pl + across)}px`)
          set(element, 'padding-right', `${round(pr + across)}px`)
          // Grown to its text, the ellipse is √2 times as tall as its text rectangle.
          const text = element.clientHeight
          down = (text * (Math.SQRT2 - 1)) / 2
        }
      } else {
        const written = element.dataset.radius
        // Grown to its text, the rectangle is taller by its corners' inset: its shorter side,
        // and so a radius in % of it and the half it stops at, are of the height it ends with.
        const grows = element.dataset.shapeFit !== undefined
        const share = written?.endsWith('%') ? px(written) / 100 : undefined
        const tall = share === undefined ? height : (share * height) / (1 - 2 * share * INSET)
        const radius = !written
          ? 0
          : share === undefined
            ? px(written)
            : grows && height + 2 * tall * INSET <= width
              ? tall
              : share * (grows ? width : Math.min(width, height))
        const most = grows
          ? Math.min(width / 2, height / (2 * (1 - INSET)))
          : Math.min(width, height) / 2
        const corner = Math.min(Math.max(0, radius), most)
        if (written) set(element, 'border-radius', `${round(corner)}px`)
        across = corner * INSET
        down = across
      }
      if (!across && !down) continue
      set(element, 'padding-top', `${round(pt + down)}px`)
      set(element, 'padding-bottom', `${round(pb + down)}px`)
      set(element, 'padding-left', `${round(pl + across)}px`)
      set(element, 'padding-right', `${round(pr + across)}px`)
      element.dataset.shapeInset = `${round(across)} ${round(down)}`
    }
}
