/**
 * The cascade layer every theme's CSS is drawn in (THM-021): the built-in slide rules, a theme
 * document's CSS and its theme data. The deck's own CSS and an element's `style` stay outside any
 * layer, so they win over a theme rule whatever its specificity.
 */
export const THEME_LAYER = 'koma-theme'

/** `css` inside the theme layer; nothing for no rules, so an empty sheet stays empty. */
export function inThemeLayer(css: string): string {
  return css.trim() ? `@layer ${THEME_LAYER} {\n${css}\n}` : ''
}
