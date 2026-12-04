/**
 * The deck's theme for every slide in this window (THM-003). Theme rules
 * apply under `[data-deck-theme="name"]`, so naming the theme once on the
 * document root reaches the canvas, the slide list, presenting, the reader,
 * printing and export alike.
 */
export function showDeckTheme(theme: string | undefined) {
  if (theme) document.documentElement.dataset.deckTheme = theme
}
