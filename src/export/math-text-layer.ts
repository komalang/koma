const SVG = 'http://www.w3.org/2000/svg'

/**
 * Gives each drawn formula of a print snapshot its TeX as invisible text, so the PDF's text can be
 * searched and copied with its formulas (EXP-001). MathJax draws a formula as paths, and Chrome's
 * PDF keeps no text for an SVG's title or an `aria-label`; it does keep transparent SVG text. The
 * text is an SVG `<text>` inside the formula's own drawing, stretched over its view box: it makes
 * no box in the page's layout, so no line, title or box is measured or set differently.
 */
export function addMathTextLayer(root: ParentNode) {
  const formulas = root.querySelectorAll<HTMLElement>('.math-render[data-math-status="ready"]')
  for (const formula of formulas) {
    const tex = formula.getAttribute('aria-label')?.replace(/\s+/g, ' ').trim()
    const drawing = formula.querySelector<SVGSVGElement>(':scope > svg')
    if (!tex || !drawing || drawing.querySelector(':scope > text.math-text')) continue
    const view = drawing.viewBox.baseVal
    if (!view?.width || !view.height) continue
    const text = document.createElementNS(SVG, 'text')
    text.setAttribute('class', 'math-text')
    text.setAttribute('aria-hidden', 'true')
    // Inline, so no style sheet's fill for a formula's drawing paints it.
    text.setAttribute('style', 'fill: transparent; stroke: none')
    // On the formula's baseline region, from its left edge to its right, at most its height.
    const size = view.height * 0.6
    text.setAttribute('x', String(view.x))
    text.setAttribute('y', String(view.y + view.height * 0.8))
    text.setAttribute('font-size', String(size))
    text.setAttribute('textLength', String(view.width))
    text.setAttribute('lengthAdjust', 'spacingAndGlyphs')
    text.textContent = tex
    drawing.append(text)
  }
}
