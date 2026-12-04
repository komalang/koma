/** Shared Koma CSS grammar: plain CSS, whose at-rules Koma reads by name (LANG-020, LANG-026). */
import * as css from 'css-tree'

/**
 * The longest text the CSS parser reads right: it keeps where each token ends in 24 bits, so past
 * 16 MiB its tokens are wrong and parsing can run on forever. A theme whose fonts are written into
 * its CSS reaches that (THM-013).
 */
export const MAX_CSS_TEXT = 0xffffff

/** CSS longer than the parser reads right is refused at once rather than read wrongly. */
export const parseKomaCss = ((source: string, options?: css.ParseOptions) => {
  if (source.length > MAX_CSS_TEXT)
    throw new Error(`CSS is ${source.length} characters, more than the ${MAX_CSS_TEXT} it can be`)
  return css.parse(source, options)
}) as typeof css.parse
