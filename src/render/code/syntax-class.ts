import type { SyntaxTag } from '../../core/lang/tokens'

/** The class a lexical tag is shown with, in the source pane and in source shown as text. */
export const syntaxClass = (tag: SyntaxTag): string => `koma-syntax-${tag}`
