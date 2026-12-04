/**
 * The text inside a box: Markdown and LaTeX, read into the core's text vocabulary (LANG-011).
 *
 * Marks follow Markdown's meaning (`*a*` emphasis, `**b**` strong importance, `~~s~~` struck);
 * how they look is the theme's choice. A newline inside a paragraph is a line break.
 */

export { fenceCloses, fenceOpen } from './markdown-block-marks'
export { parseBlocks } from './markdown-blocks'
export { parseInline } from './markdown-inline'
export { type InlineSpan, KOMA_UNDERSCORES, type Underscores } from './markdown-marks'
