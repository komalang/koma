/**
 * The comment mark (LANG-003): a `;` at the start of a line, after its structural indentation,
 * through to the line's end. A `;` later in the line, and the full-width `；`, are text; `\;`
 * starts a line with a literal `;`. `//` is ordinary text.
 */

/** The mark that starts a comment line. */
export const COMMENT_MARK = ';'

/** Whether `text`, from `at` (its structural margin), starts a comment line. */
export const startsComment = (text: string, at = 0): boolean => text.startsWith(COMMENT_MARK, at)

/**
 * A comment line's text in the standard form (LANG-019): one space after `;`. A comment with
 * nothing in it stays `;`, and one already spaced (or tab-led), or a run of `;`, is kept as written.
 */
export function standardComment(comment: string): string {
  if (!comment.startsWith(COMMENT_MARK)) return comment
  const rest = comment.slice(COMMENT_MARK.length)
  // A run of marks (`;;; Section`) is the author's own rule line, left as it is.
  return !rest.trim() || /^[ \t;]/.test(rest) ? comment : `${COMMENT_MARK} ${rest}`
}
