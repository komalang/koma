import { payloadMargin } from '../ast/payload'
import { type Line, SAID_AS_TEXT } from '../parser/lines'
import type { TextChange } from '../text'
import { standardComment } from './comment-mark'

/** Add only missing structural ASCII spaces; excess indentation belongs to Markdown.
 * Newlines and empty lines stay byte-for-byte intact. The caller guards whole-document meaning.
 */
export function bodyIndentation(
  lines: readonly Line[],
  picked: ReadonlySet<number> | null,
  uncertain: (position: number) => boolean,
  protectedPages: ReadonlySet<number>,
): TextChange[] {
  const changes: TextChange[] = []
  let depth = 0,
    page = 0
  let run: Line[] = []
  const flush = () => {
    const current = run
    run = []
    if (
      !current.length ||
      protectedPages.has(page) ||
      current.some((line) => uncertain(line.from) || (picked && !picked.has(line.index)))
    )
      return
    const after = current.map((line) => {
      // A line of dashes or a tab-indented line is said by the reader and formatted as the text
      // it is (LANG-011, LANG-019).
      if (
        !line.text.trim() ||
        (line.kind === 'text' && line.finding && !SAID_AS_TEXT.has(line.finding))
      )
        return line.text
      const prefix = /^ */.exec(line.text)?.[0].length ?? 0
      const indented = ' '.repeat(Math.max(0, depth * 2 - prefix)) + line.text
      return line.kind === 'comment' ? spacedComment(indented, depth) : indented
    })
    current.forEach((line, index) => {
      const insert = after[index]
      if (insert !== undefined && insert !== line.text)
        changes.push({ from: line.from, to: line.to, insert })
    })
  }
  for (const line of lines) {
    if (depth && (line.kind === 'text' || line.kind === 'comment' || line.kind === 'fenced'))
      run.push(line)
    else {
      flush()
      if (line.kind === 'open') depth++
      else if (line.kind === 'close') depth = Math.max(0, depth - 1)
      else if (line.kind === 'page') {
        depth = 0
        page++
      }
    }
  }
  flush()
  return changes
}

/**
 * A comment line with one space after its `;` (LANG-019), its structural margin and line end as
 * written. A comment with nothing in it, or one already spaced, is left as it is.
 */
export function spacedComment(text: string, depth: number): string {
  const at = payloadMargin(text, depth)
  const cr = text.endsWith('\r') ? '\r' : ''
  const body = cr ? text.slice(at, -1) : text.slice(at)
  return text.slice(0, at) + standardComment(body) + cr
}
