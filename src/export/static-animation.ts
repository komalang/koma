/**
 * A style sheet that keeps the pseudo-elements of every page drawn under `root` still, for
 * export-only DOM that draws many pages one after another: put in once, so the document's style
 * is not worked out again for each page.
 */
export function stillPseudoElements(root: HTMLElement): HTMLStyleElement {
  root.setAttribute('data-koma-still', '')
  const style = root.ownerDocument.createElement('style')
  style.textContent = [
    '[data-koma-still] .slide::before',
    '[data-koma-still] .slide::after',
    '[data-koma-still] .slide *::before',
    '[data-koma-still] .slide *::after',
  ]
    .join(',')
    .concat('{animation:none!important}')
  return style
}

/**
 * Disable motion on export-only DOM, leaving the authored base style and the editor untouched.
 * `pseudoElements: false` leaves the pseudo-elements to a `stillPseudoElements` sheet around it.
 */
export function freezeAnimations(
  root: HTMLElement,
  { pseudoElements = true }: { pseudoElements?: boolean } = {},
): void {
  // Pseudo-elements cannot carry inline styles. Override their animation as well;
  // a later cancellation handles any higher-specificity important rule.
  if (pseudoElements) {
    const pseudo = root.ownerDocument.createElement('style')
    pseudo.textContent =
      '.slide::before,.slide::after,.slide *::before,.slide *::after{animation:none!important}'
    root.prepend(pseudo)
  }
  for (const slide of root.querySelectorAll<HTMLElement>('.slide')) {
    for (const element of [slide, ...slide.querySelectorAll<HTMLElement | SVGElement>('*')])
      element.style.setProperty('animation', 'none', 'important')
  }
  cancelStaticAnimations(root)
}

/** Call after insertion as CSS animations do not exist while a print tree is detached. */
export function cancelStaticAnimations(root: HTMLElement): void {
  if (!root.isConnected) return
  for (const animation of root.getAnimations({ subtree: true })) animation.cancel()
}
