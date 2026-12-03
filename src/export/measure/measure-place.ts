import { drawnTurn } from '../../render/box'
import type { Frame } from './measure-types'

export type Place = Omit<Frame, 'paragraphs' | 'pictures'>

/**
 * The pixels' alpha as drawn: their own and that of each element holding them on the page, as an
 * element that holds only a picture fades it with its `style` opacity (AST-010). Absent at the
 * default so normal exports retain their old options.
 */
export function alphaOf(element: Element): { opacity?: number } {
  let opacity = 1
  for (
    let at: Element | null = element;
    at && !at.classList.contains('slide');
    at = at.parentElement
  ) {
    const own = Number.parseFloat(getComputedStyle(at).opacity)
    if (Number.isFinite(own) && own >= 0) opacity *= own
  }
  return opacity < 1 ? { opacity } : {}
}

/**
 * A box's place: as written, before its turn. The page's bands are not positioned, so a frame's
 * offsets, in the body or the footer band alike, are from the page's corner (THM-023).
 */
export const placeOf = (box: HTMLElement): Place => {
  return {
    x: box.offsetLeft,
    y: box.offsetTop,
    w: box.offsetWidth,
    h: box.offsetHeight,
    r: drawnTurn(box),
  }
}

/** A place less the line drawn round its edges, as a figure's picture sits inside its line. */
export function insideLine<T extends { x: number; y: number; w: number; h: number }>(
  element: Element,
  place: T,
): T {
  const style = getComputedStyle(element)
  const side = (name: 'Top' | 'Right' | 'Bottom' | 'Left') =>
    style[`border${name}Style`] === 'none' ? 0 : Number.parseFloat(style[`border${name}Width`]) || 0
  const [top, right, bottom, left] = [side('Top'), side('Right'), side('Bottom'), side('Left')]
  return {
    ...place,
    x: place.x + left,
    y: place.y + top,
    w: place.w - left - right,
    h: place.h - top - bottom,
  }
}

/** A slot's or a value's place in the slide, wherever the layout or a template puts it. */
export function placeIn(element: HTMLElement, section: HTMLElement): Place {
  const rect = element.getBoundingClientRect()
  const origin = section.getBoundingClientRect()
  return {
    x: rect.left - origin.left,
    y: rect.top - origin.top,
    w: rect.width,
    h: rect.height,
    r: 0,
  }
}
