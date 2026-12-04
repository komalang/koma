/** Whether an element's own `style` shows a surface (THM-008), read where the style is written. */
import { elementStyleValue } from '../../css/element-style'

/** A value that draws nothing: no colour, no line, no shadow. */
const NOTHING =
  /^(?:transparent|none|hidden|initial|unset|0|0px|rgba?\([^)]*[,/]\s*0(?:\.0*)?\s*\))$/u

const drawsSomething = (value: string | undefined) =>
  value !== undefined && value.trim() !== '' && !NOTHING.test(value.trim().toLowerCase())

const SIDES = ['top', 'right', 'bottom', 'left'] as const

/** The value of `side` in a one-to-four value list such as `border-width: 2px 0`. */
function sideOf(values: string, index: number): string | undefined {
  const parts = values.trim().split(/\s+/u)
  const at = [
    [0, 0, 0, 0],
    [0, 1, 0, 1],
    [0, 1, 2, 1],
    [0, 1, 2, 3],
  ][parts.length - 1]?.[index]
  return at === undefined ? undefined : parts[at]
}

const LINE_STYLES = /^(?:none|hidden|dotted|dashed|solid|double|groove|ridge|inset|outset)$/u

/**
 * Whether one side of an element's own `style` draws a line: a line style other than none, from
 * the side's own `border-<side>-style`, its `border-<side>` shorthand or `border-style`, and a
 * width that is not 0 when one is written.
 */
function drawsSide(style: string, index: number): boolean {
  const side = SIDES[index]
  const shorthand = elementStyleValue(style, `border-${side}`)?.trim().split(/\s+/u) ?? []
  const lineStyle =
    elementStyleValue(style, `border-${side}-style`) ??
    shorthand.find((part) => LINE_STYLES.test(part.toLowerCase())) ??
    (() => {
      const all = elementStyleValue(style, 'border-style')
      return all === undefined ? undefined : sideOf(all, index)
    })()
  if (!drawsSomething(lineStyle)) return false
  const width =
    elementStyleValue(style, `border-${side}-width`) ??
    shorthand.find((part) => /^[\d.]/u.test(part)) ??
    (() => {
      const all = elementStyleValue(style, 'border-width')
      return all === undefined ? undefined : sideOf(all, index)
    })()
  return width === undefined || drawsSomething(width)
}

/**
 * Whether an element's own `style` shows a surface: a fill, a line or a shadow (THM-008). Such a
 * box takes the theme's room inside, as a styled one does. A line shows when a line style is
 * written that is not none on some side and its width, when written, is not 0 on that side; a
 * side's own line (`border-bottom: 2px solid`, LANG-004) counts as one.
 */
export function showsSurface(style: string): boolean {
  if (!style.trim()) return false
  if (drawsSomething(elementStyleValue(style, 'background-color'))) return true
  if (drawsSomething(elementStyleValue(style, 'box-shadow'))) return true
  return SIDES.some((_, index) => drawsSide(style, index))
}
