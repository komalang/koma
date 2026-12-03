/** How a line or a curve inside a page is drawn: its heads and stroke (INS-011, LANG-031). */

import { elementStyleValue } from '../../core/lang/css/element-style'
import { curveProgramOf, readKomaCurve } from '../../core/lang/semantics/charts/koma-curve'
import {
  lineHeadShapes,
  lineHeadSizes,
  type Route,
} from '../../core/lang/semantics/elements/koma-line'
import { type Node, text } from '../../core/lang/tree'
import type { Arrow, CurveData } from '../../core/model/box'
import { type LineLook, lineStroke } from '../box'

/**
 * A curve inside another element (LANG-031), drawn through no point until the page knows its
 * size; one with no `h` is a quarter as tall as it is wide.
 */
export function nestedCurve(k: Node): CurveData | undefined {
  const read = readKomaCurve(k)
  const program = curveProgramOf(k)
  if (read.problems.length || !program) return undefined
  return { ...read.curve, program: program.program, runs: [] }
}

/** A line's heads in the shapes its classes and `style` give (INS-011), and its own stroke. */
export const lineLookOf = (
  k: Node,
  {
    arrow,
    route,
    smooth,
  }: {
    arrow: Arrow
    route?: Route | undefined
    smooth?: true | undefined
  },
  appearance: string,
): LineLook => ({
  arrow,
  ...(smooth ? { smooth: true } : {}),
  ...(route ? { route } : {}),
  heads: lineHeadShapes(
    (text(k, 'class') ?? '').split(/\s+/u).filter(Boolean),
    text(k, 'style') ?? '',
  ),
  sizes: lineHeadSizes(text(k, 'style') ?? ''),
  ...widthOf(appearance),
  stroke: lineStroke(appearance),
})

/** The width a line's `style` writes in px, which its heads follow until the page measures it. */
function widthOf(appearance: string): { width?: number } {
  const match = elementStyleValue(appearance, 'stroke-width')
    ?.trim()
    .match(/^(\d+(?:\.\d+)?)px$/u)
  return match ? { width: Number(match[1]) } : {}
}
