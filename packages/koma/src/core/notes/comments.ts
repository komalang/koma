/**
 * Comments in speaker notes (LANG-003): a line that starts with `;` is kept in the source and
 * neither shown nor exported. Inside a code fence or a `$$` block it is the block's text, and
 * `\;` starts a line with a literal `;`.
 */
import { noteLineKinds } from '../lang/parser/notes-parts'

export { noteLineKinds }

/**
 * Notes as shown: comment lines taken out. With `plain`, a leading `\;` is written `;`, and a
 * leading `\//` (written when `//` was a comment) `//`, as Markdown would draw them, for a target
 * that takes the notes as plain text.
 */
export function withoutComments(text: string, plain = false): string {
  const lines = text.split('\n')
  const kinds = noteLineKinds(lines)
  return lines
    .flatMap((line, at) => {
      const kind = kinds[at]
      if (kind === 'comment') return []
      return [kind === 'text' && plain && /^\\(?:;|\/\/)/.test(line) ? line.slice(1) : line]
    })
    .join('\n')
}
