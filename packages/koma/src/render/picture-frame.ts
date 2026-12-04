/**
 * A figure's line round its picture (LANG-004): how much room the line takes across and down, so
 * the picture shown and its line together stay inside the picture's area.
 */

const SIDES = ['top', 'right', 'bottom', 'left'] as const
type Side = (typeof SIDES)[number]

const LINE_STYLES = /^(?:none|hidden|dotted|dashed|solid|double|groove|ridge|inset|outset)$/u
const KEYWORD_WIDTHS: Readonly<Record<string, string>> = {
  thin: '1px',
  medium: '3px',
  thick: '5px',
}

/** A width as CSS can add it up: a length, a keyword's length, or a function such as `var()`. */
function widthOf(value: string): string | undefined {
  const word = value.trim().toLowerCase()
  if (KEYWORD_WIDTHS[word]) return KEYWORD_WIDTHS[word]
  return /^(?:[-+.\d]|calc\(|var\(|min\(|max\(|clamp\()/u.test(word) ? value.trim() : undefined
}

/** The parts of a one-to-four value list, top, right, bottom, left, as CSS spreads them. */
function spread(value: string): [string, string, string, string] | undefined {
  const parts = value.trim().split(/\s+(?![^(]*\))/u)
  const [a, b = a, c = a, d = b] = parts
  if (!a || parts.length > 4) return undefined
  return [a, b as string, c as string, d as string]
}

/**
 * The room a frame's line takes across (left and right) and down (top and bottom), as CSS
 * lengths, from the declarations it is drawn with, in order: a side with no line style, or
 * `none` or `hidden`, takes none, as CSS draws it.
 */
export function frameRoom(css: string): { across: string; down: string } {
  const width: Record<Side, string> = { top: '3px', right: '3px', bottom: '3px', left: '3px' }
  const line: Record<Side, string> = { top: 'none', right: 'none', bottom: 'none', left: 'none' }
  for (const declaration of css.split(';')) {
    const at = declaration.indexOf(':')
    if (at < 0) continue
    const property = declaration.slice(0, at).trim().toLowerCase()
    const value = declaration
      .slice(at + 1)
      .replace(/!important\s*$/iu, '')
      .trim()
    if (property === 'border-width' || property === 'border-style') {
      const sides = spread(value)
      if (!sides) continue
      SIDES.forEach((side, index) => {
        const part = sides[index] as string
        if (property === 'border-style') line[side] = part.toLowerCase()
        else width[side] = widthOf(part) ?? width[side]
      })
      continue
    }
    const side = /^border-(top|right|bottom|left)(?:-(width|style))?$/u.exec(property)
    if (!side) continue
    const name = side[1] as Side
    if (side[2] === 'width') width[name] = widthOf(value) ?? width[name]
    else if (side[2] === 'style') line[name] = value.toLowerCase()
    else {
      // `border-<side>: 2px solid #2d287f` resets the side's width and style to what it names.
      const parts = value.split(/\s+(?![^(]*\))/u)
      width[name] = parts.map(widthOf).find((part) => part !== undefined) ?? '3px'
      line[name] =
        parts.find((part) => LINE_STYLES.test(part.toLowerCase()))?.toLowerCase() ?? 'none'
    }
  }
  const taken = (side: Side) =>
    line[side] === 'none' || line[side] === 'hidden' ? '0px' : width[side]
  return {
    across: `calc(${taken('left')} + ${taken('right')})`,
    down: `calc(${taken('top')} + ${taken('bottom')})`,
  }
}

/**
 * The element a drawn element's line is on: a figure's picture's frame when it has one
 * (LANG-004), otherwise the element itself.
 */
export function lineDrawnOn(element: HTMLElement): HTMLElement {
  if (element.dataset.tag !== 'figure') return element
  return (
    element.querySelector<HTMLElement>(
      ':scope > .koma-figure > .koma-figure-media > .koma-crop-room > .koma-crop',
    ) ?? element
  )
}
