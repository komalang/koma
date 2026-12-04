import { MATH_PARTS } from '../math/math-engine'

/** Computed colors use rgba or a slash alpha for zero opacity. */
export const transparentTextColor = (color: string) =>
  color === 'transparent' ||
  /^rgba\([^)]*,\s*0(?:\.0+)?\)$/.test(color) ||
  /\/\s*0(?:\.0+)?%?\s*\)$/.test(color)

/** Read-only horizontal text bounds for layout diagnostics, without changing automatic fitting. */
export function horizontalTextOverflow(frame: HTMLElement): boolean {
  const box = frame.getBoundingClientRect()
  const slide = frame.closest<HTMLElement>('.slide')
  const page = slide?.getBoundingClientRect()
  const scale = slide && page ? page.width / slide.offsetWidth : 1
  const tolerance = scale || 1
  const left = Math.max(box.left, page?.left ?? box.left) - tolerance
  const right = Math.min(box.right, page?.right ?? box.right) + tolerance
  const walker = document.createTreeWalker(frame, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement
    if (!parent || !node.textContent?.trim()) continue
    // A nested koma has its own bounds and diagnostic. Generated values and assistive math do
    // not belong to this frame's text; SVG diagrams and CSS decoration are not text frames.
    if (parent.closest('.koma, .slot') !== frame) continue
    if (parent.closest(`svg,script,style,.value,${MATH_PARTS.assistiveOnly}`)) continue
    const type = getComputedStyle(parent)
    // Text fill can explicitly override a transparent color. A visible stroke or clipped
    // background may still paint the letters when the fill itself is transparent.
    let painted =
      !transparentTextColor(type.webkitTextFillColor || type.color) ||
      (Number.parseFloat(type.webkitTextStrokeWidth) > 0 &&
        !transparentTextColor(type.webkitTextStrokeColor))
    // Visibility is inherited but may be restored on a descendant; opacity cannot be.
    let visible = type.visibility === 'visible'
    for (let at: Element | null = parent; at; at = at.parentElement) {
      const style = getComputedStyle(at)
      if (style.display === 'none' || Number(style.opacity) === 0) {
        visible = false
        break
      }
      if (
        style.backgroundClip.split(',').some((clip) => clip.trim() === 'text') &&
        (style.backgroundImage !== 'none' || !transparentTextColor(style.backgroundColor))
      )
        painted = true
    }
    if (!visible || !painted) continue
    // Range rectangles measure the laid-out advances, not shadows, outlines, pseudo elements
    // or a font's ink overhang. Use the individual lines, not their union across line breaks.
    // Measure the runs that paint: a space where a line wraps hangs past the edge unpainted.
    const text = node.textContent
    for (const run of text.matchAll(/\S+/g)) {
      range.setStart(node, run.index)
      range.setEnd(node, run.index + run[0].length)
      if (
        [...range.getClientRects()].some(
          (rect) => rect.width > 0 && (rect.left < left || rect.right > right),
        )
      )
        return true
    }
  }
  return false
}
