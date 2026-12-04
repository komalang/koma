import type { BlockContext, Line } from '@lezer/markdown'

/** Math blocks and directives are only read at the top level of a slide in this version. */
export const atTopLevel = (cx: BlockContext, line: Line) =>
  line.indent < 4 && cx.parentType().name === 'Document'
