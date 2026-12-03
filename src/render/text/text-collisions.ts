import { MATH_PARTS } from '../math/math-engine'

/** Read-only text geometry for generated footer collisions (CLI-008, LANG-024). */
export interface TextCollision {
  element: HTMLElement
  target: 'references' | 'page number'
}

type Rect = Pick<DOMRectReadOnly, 'left' | 'right' | 'top' | 'bottom'>

/** Exclude invisible text, and clip runs to ancestors that actually clip their contents. */
function visibleRect(rect: Rect, parent: Element, root: HTMLElement): Rect | undefined {
  let { left, right, top, bottom } = rect
  for (let at: Element | null = parent; at; at = at.parentElement) {
    const style = getComputedStyle(at)
    if (style.display === 'none' || style.visibility !== 'visible' || Number(style.opacity) === 0)
      return undefined
    const clip = at.getBoundingClientRect()
    if (/(hidden|clip|scroll|auto)/.test(style.overflowX)) {
      left = Math.max(left, clip.left)
      right = Math.min(right, clip.right)
    }
    if (/(hidden|clip|scroll|auto)/.test(style.overflowY)) {
      top = Math.max(top, clip.top)
      bottom = Math.min(bottom, clip.bottom)
    }
    if (at === root) break
  }
  return right > left && bottom > top ? { left, right, top, bottom } : undefined
}

/** Spaces do not paint: do not mistake the gap between two words for a collision. */
function words(node: Text, root: HTMLElement): Rect[] {
  const parent = node.parentElement
  if (!parent || parent.closest(`script,style,defs,${MATH_PARTS.assistiveOnly},.box-editor`))
    return []
  const style = getComputedStyle(parent)
  const transparent = (color: string) =>
    color === 'transparent' || /^rgba\([^)]*,\s*0(?:\.0+)?\)$/.test(color)
  if (transparent(style.color) || transparent(style.webkitTextFillColor)) return []
  const rects: Rect[] = []
  const range = document.createRange()
  for (const match of node.data.matchAll(/\S+/gu)) {
    range.setStart(node, match.index)
    range.setEnd(node, match.index + match[0].length)
    for (const rect of range.getClientRects()) {
      const visible = visibleRect(rect, parent, root)
      if (visible) rects.push(visible)
    }
  }
  return rects
}

function textNodes(root: Element): Text[] {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const nodes: Text[] = []
  for (let node = walker.nextNode(); node; node = walker.nextNode()) nodes.push(node as Text)
  return nodes
}

/**
 * Only authored text versus generated references/page numbers, never arbitrary box pairs.
 * Call after fonts/images and the normal fit pass. Range rectangles measure rendered text
 * runs, not exact painted glyph outlines. Keep a half logical-pixel tolerance at any scale.
 */
export function generatedTextCollisions(section: HTMLElement): TextCollision[] {
  const targets = [
    ...section.querySelectorAll<HTMLElement>('[data-slot="references"]'),
    ...section.querySelectorAll<HTMLElement>(':scope > .koma-page-footer [data-value="page"]'),
    ...section.querySelectorAll<HTMLElement>(':scope > .koma-page-footer [data-value="pages"]'),
  ].map((element) => ({
    element,
    target:
      element.dataset.slot === 'references' ? ('references' as const) : ('page number' as const),
    rects: textNodes(element).flatMap((node) => words(node, section)),
  }))
  if (!targets.some(({ rects }) => rects.length)) return []
  const scale = section.getBoundingClientRect().width / section.offsetWidth
  const tolerance = 0.5 * (scale || 1)
  const found = new Map<HTMLElement, Set<TextCollision['target']>>()
  for (const node of textNodes(section)) {
    const parent = node.parentElement
    if (!parent || targets.some(({ element }) => element.contains(node))) continue
    const owner =
      parent.closest<HTMLElement>('.koma[data-from]') ?? parent.closest<HTMLElement>('[data-from]')
    if (!owner) continue
    const rects = words(node, section)
    for (const target of targets) {
      if (found.get(owner)?.has(target.target)) continue
      const overlaps = rects.some((a) =>
        target.rects.some(
          (b) =>
            Math.min(a.right, b.right) - Math.max(a.left, b.left) > tolerance &&
            Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > tolerance,
        ),
      )
      if (!overlaps) continue
      const names = found.get(owner) ?? new Set<TextCollision['target']>()
      names.add(target.target)
      found.set(owner, names)
    }
  }
  return [...found].flatMap(([element, names]) => [...names].map((target) => ({ element, target })))
}
