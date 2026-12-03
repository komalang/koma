import { hexOf } from '../look'
import { entranceTimingOf } from '../measure-motion'
import { PptxLimitError } from '../pptx/pptx-limit'
import { placeIn } from './measure-place'
import type { PageEdge, SplitRule } from './measure-types'

/**
 * The lines the page draws along its edges (PAGE-008), each side as drawn. A line that is not
 * solid is refused, as an element's is (LANG-004): PowerPoint has it as a filled strip.
 */
export function pageEdgesOf(section: HTMLElement, page: number): PageEdge[] {
  const layer = section.querySelector<HTMLElement>(':scope > .page-border')
  if (!layer) return []
  const style = getComputedStyle(layer)
  return (['Top', 'Right', 'Bottom', 'Left'] as const).flatMap((name) => {
    const line = style[`border${name}Style`]
    const width = Number.parseFloat(style[`border${name}Width`])
    const color = hexOf(style[`border${name}Color`])
    if (line === 'none' || line === 'hidden' || !(width > 0) || !color) return []
    if (line !== 'solid') throw new PptxLimitError(page, `${line} page borders`)
    return [{ side: name.toLowerCase() as PageEdge['side'], color, width }]
  })
}

/**
 * The rules ruled splits draw (LANG-023): in the middle of each gap between two regions, as long
 * as the split, in the colour and width the slide draws them.
 */
export function splitRulesOf(section: HTMLElement): SplitRule[] {
  return [...section.querySelectorAll<HTMLElement>('.koma-split[data-ruled]')].flatMap((split) => {
    const across = split.dataset.axis !== 'y'
    const entrance = entranceTimingOf(split)
    const motion = entrance ? { entrance } : {}
    const box = placeIn(split, section)
    const regions = [...split.children].filter(
      (child): child is HTMLElement => child instanceof HTMLElement && child.matches('.koma'),
    )
    return regions.slice(1).flatMap((region, index) => {
      const before = regions[index]
      if (!before) return []
      const drawn = getComputedStyle(region, '::after')
      const color = hexOf(drawn.backgroundColor)
      const width = Number.parseFloat(across ? drawn.width : drawn.height)
      if (!color || !(width > 0)) return []
      const a = placeIn(before, section)
      const b = placeIn(region, section)
      if (across) {
        const x = (a.x + a.w + b.x) / 2
        return [{ x1: x, y1: box.y, x2: x, y2: box.y + box.h, width, color, ...motion }]
      }
      const y = (a.y + a.h + b.y) / 2
      return [{ x1: box.x, y1: y, x2: box.x + box.w, y2: y, width, color, ...motion }]
    })
  })
}

/**
 * The rules flow columns draw between two columns that both hold something (LYT-023): in the
 * middle of each column gap, as long as the column set they part, in the colour and width the
 * page draws them. A spanning item ends one column set and starts the next.
 */
export function flowColumnRulesOf(section: HTMLElement): SplitRule[] {
  return [...section.querySelectorAll<HTMLElement>('[data-flow-columns]')].flatMap((container) => {
    const style = getComputedStyle(container)
    const width = Number.parseFloat(style.columnRuleWidth)
    const color = hexOf(style.columnRuleColor)
    if (style.columnRuleStyle === 'none' || style.columnRuleStyle === 'hidden') return []
    if (!(width > 0) || !color) return []
    const origin = section.getBoundingClientRect()
    const box = container.getBoundingClientRect()
    const side = (name: 'Left' | 'Right' | 'Top' | 'Bottom') =>
      (Number.parseFloat(style[`padding${name}`]) || 0) +
      (Number.parseFloat(style[`border${name}Width`]) || 0)
    const left = box.left + side('Left')
    const inner = box.width - side('Left') - side('Right')
    const bottom = box.bottom - side('Bottom')
    const fontSize = Number.parseFloat(style.fontSize) || 16
    const gap = style.columnGap === 'normal' ? fontSize : Number.parseFloat(style.columnGap) || 0
    const count = Number.parseFloat(style.columnCount)
    const least = Number.parseFloat(style.columnWidth)
    const fit = least > 0 ? Math.max(1, Math.floor((inner + gap) / (least + gap))) : undefined
    const columns = count > 0 ? Math.min(count, fit ?? count) : (fit ?? 1)
    if (columns < 2) return []
    const step = (inner - (columns - 1) * gap) / columns + gap
    const entrance = entranceTimingOf(container)
    const motion = entrance ? { entrance } : {}
    const sets: HTMLElement[][] = [[]]
    for (const item of container.children) {
      if (!(item instanceof HTMLElement) || item.hasAttribute('data-free')) continue
      if (getComputedStyle(item).columnSpan === 'all') sets.push([])
      else sets.at(-1)?.push(item)
    }
    const fills = style.columnFill === 'auto' && !container.hasAttribute('data-column-fill-unused')
    return sets.flatMap((items, index) => {
      const pieces = items.flatMap((item) =>
        [...item.getClientRects()].filter((rect) => rect.width > 0 && rect.height > 0),
      )
      if (!pieces.length) return []
      const used = new Set(pieces.map((rect) => Math.round((rect.left - left) / step)))
      const top = Math.min(...pieces.map((rect) => rect.top))
      const last = index === sets.length - 1
      const end = last && fills ? bottom : Math.max(...pieces.map((rect) => rect.bottom))
      const rules: SplitRule[] = []
      for (let column = 0; column < columns - 1; column++) {
        if (!used.has(column) || !used.has(column + 1)) continue
        const x = left + (column + 1) * step - gap / 2 - origin.left
        rules.push({
          x1: x,
          y1: top - origin.top,
          x2: x,
          y2: end - origin.top,
          width,
          color,
          ...motion,
        })
      }
      return rules
    })
  })
}
