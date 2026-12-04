/** The panels and rules drawn in an exported frame, in logical pixels from its corner (EXP-002). */
import { hexOf } from '../look'

/** A panel drawn behind a block, as code has, in logical pixels from the frame's corner. */
export interface Panel {
  x: number
  y: number
  w: number
  h: number
  fill: string
}

/**
 * The panels behind a frame's code blocks, in their drawn colour (EXP-002), and the short rule a
 * theme stands a cover's or a section's subtitle under (THM-014).
 */
export function panelsOf(element: HTMLElement): Panel[] {
  const origin = element.getBoundingClientRect()
  const blocks = [...element.querySelectorAll<HTMLElement>('pre')].flatMap((pre) => {
    const fill = hexOf(getComputedStyle(pre).backgroundColor)
    if (!fill) return []
    const rect = pre.getBoundingClientRect()
    return [
      { x: rect.left - origin.left, y: rect.top - origin.top, w: rect.width, h: rect.height, fill },
    ]
  })
  const rule = headingRuleOf(element)
  return rule ? [rule, ...blocks] : blocks
}

const HEADING_RULE = '.koma:is([data-layout="cover"], [data-layout="section"])[data-tag="subtitle"]'

/** The short rule drawn before a cover's or a section's subtitle, where its theme draws one. */
function headingRuleOf(element: HTMLElement): Panel | undefined {
  if (!element.matches(HEADING_RULE)) return undefined
  const drawn = getComputedStyle(element, '::before')
  const fill = hexOf(drawn.backgroundColor)
  const w = Number.parseFloat(drawn.width)
  const h = Number.parseFloat(drawn.height)
  if (!fill || !(w > 0) || !(h > 0)) return undefined
  // The rule stands first in the subtitle, inside its padding and border, and after its own
  // margin where a theme centres it.
  const style = getComputedStyle(element)
  const margin = Number.parseFloat(drawn.marginLeft)
  return {
    x:
      Number.parseFloat(style.paddingLeft) +
      Number.parseFloat(style.borderLeftWidth) +
      (Number.isFinite(margin) ? margin : 0),
    y: Number.parseFloat(style.paddingTop) + Number.parseFloat(style.borderTopWidth),
    w,
    h,
    fill,
  }
}

/** A horizontal rule as drawn (LANG-011), in logical pixels from the frame's corner. */
export interface HorizontalRule {
  x: number
  y: number
  w: number
  /** Its thickness. */
  width: number
  color: string
}

/** The horizontal rules of a frame, `***` in the source, each a line of its drawn colour. */
export function horizontalRulesOf(element: HTMLElement): HorizontalRule[] {
  const origin = element.getBoundingClientRect()
  return [...element.querySelectorAll<HTMLElement>('hr')].flatMap((hr) => {
    const style = getComputedStyle(hr)
    const rect = hr.getBoundingClientRect()
    const border = style.borderTopStyle !== 'none' && Number.parseFloat(style.borderTopWidth) > 0
    const color = hexOf(border ? style.borderTopColor : style.backgroundColor)
    const width = border ? Number.parseFloat(style.borderTopWidth) : rect.height
    if (!color || !(width > 0) || rect.width <= 0) return []
    return [
      {
        x: rect.left - origin.left,
        y: rect.top - origin.top + width / 2,
        w: rect.width,
        width,
        color,
      },
    ]
  })
}
