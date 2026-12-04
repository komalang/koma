/**
 * Splits a region by `[col]` and `[row]` (LANG-023): a run of sibling cols, with nothing between
 * them, splits its parent across, a run of rows down, each by its `weight`. The run is kept as a
 * node of its own (role `split`, axis `x` or `y`) in the place of its regions, so the source order
 * stays. A split down needs a parent whose height is known; elsewhere it is reported and its rows
 * stay in the flow.
 */
import type { Finding, FindingCode } from '../core'
import { elementStyleValue, readElementStyle } from '../css/element-style'
import { attr, isContainer, type Node, node, str, text, word } from '../tree'

const AXIS: Record<string, 'x' | 'y'> = { col: 'x', row: 'y' }

/**
 * The axis a koma splits its parent along, when it is a region: a col or a row that says no place
 * of its own; one with x or y is placed freely, as any koma is, and stays out of the split.
 */
const axisOf = (c: Node | string): 'x' | 'y' | undefined =>
  typeof c !== 'string' &&
  isContainer(c) &&
  !text(c, 'role') &&
  attr(c, 'x') === undefined &&
  attr(c, 'y') === undefined
    ? AXIS[text(c, 'name') ?? '']
    : undefined

/**
 * The space a parent's `style` puts between its regions (LANG-023): its `gap`, the column gap
 * across and the row gap down when it gives both. A look, so it is written in `style`, not as an
 * attribute.
 */
function styleGap(parent: Node, axis: 'x' | 'y'): string | undefined {
  const written = elementStyleValue(readElementStyle(text(parent, 'style') ?? '').css, 'gap')
  if (!written) return undefined
  // Two values are the row gap, then the column gap; a function keeps its spaces.
  const parts = /[()]/u.test(written) ? [written] : written.trim().split(/\s+/u)
  const value = axis === 'x' ? parts.at(-1) : parts[0]
  return value === undefined ? undefined : calcGap(value)
}

/**
 * A gap as a length `calc()` can take, since each region's share is worked out from it: a bare
 * zero and `normal` are no space (`0px`); a length or a function stays as written; anything else,
 * which a browser would not take as a gap either, is no gap of the file's, so the theme's holds.
 */
export function calcGap(value: string): string | undefined {
  const v = value.trim()
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/u.test(v)) return Number(v) === 0 ? '0px' : undefined
  if (/^normal$/iu.test(v)) return '0px'
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?(?:%|[a-z]+)$/iu.test(v)) return v
  if (/^[a-z-]*\(.*\)$/iu.test(v)) return v
  return undefined
}

/** Whether a length gives a height of its own: px always, % only of a known height. */
const sized = (k: Node, known: boolean) => {
  const h = attr(k, 'h')
  return h?.type === 'length' && (h.unit === 'px' || known)
}

/** Groups the regions under a page's body and its komas, in place. */
export function splitRegions(page: Node, findings: Finding[]): void {
  // Rows drawn only as a stand-in are refused by export: both findings are errors.
  const say = (code: FindingCode, at: Node, detail: string) =>
    findings.push(
      at.line === undefined
        ? { level: 'error', code, detail }
        : { level: 'error', code, line: at.line, detail },
    )
  const visit = (parent: Node, known: boolean) => {
    const out: (Node | string)[] = []
    const children = parent.children
    for (let i = 0; i < children.length; ) {
      const child = children[i] as Node | string
      const axis = axisOf(child)
      if (!axis) {
        out.push(child)
        if (typeof child !== 'string' && isContainer(child)) visit(child, sized(child, known))
        i++
        continue
      }
      let end = i
      while (end < children.length && axisOf(children[end] as Node | string) === axis) end++
      const regions = children.slice(i, end) as Node[]
      for (const region of regions) {
        const weight = attr(region, 'weight')
        if (weight && !(weight.type === 'number' && Number.isFinite(weight.n) && weight.n > 0))
          say(
            'bad-weight',
            region,
            String(weight.type === 'number' ? weight.n : text(region, 'weight')),
          )
      }
      if (axis === 'y' && !known) {
        // Rows cannot share a height that is not known: they stay in the flow, and that is said.
        say('split-unresolved', regions[0] as Node, 'row')
        for (const region of regions) visit(region, sized(region, false))
        out.push(...regions)
      } else {
        const split = node('container', [
          ['role', word('split')],
          ['axis', word(axis)],
        ])
        // The space between its regions is the parent's `gap` style, else the theme's (LANG-023).
        const gap = styleGap(parent, axis)
        if (gap) split.attrs.push(['gap', str(gap)])
        split.children = regions
        // A col is as tall as its split, which is known where its parent's height is; a row is
        // given its share of a known height.
        for (const region of regions) visit(region, axis === 'y' || known)
        out.push(split)
      }
      i = end
    }
    parent.children = out
  }
  for (const k of page.children) {
    if (typeof k === 'string' || !isContainer(k)) continue
    // The body and a koma placed with a height of its own have a height that is known.
    const known = text(k, 'role') === 'main' || sized(k, true)
    visit(k, known)
  }
}
