/** The marks at the head of a line that open a block in a box's text (LANG-011). */

export const LIST = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/
/** A description in a definition list: `: ` at the head of a line, after a term (LANG-030). */
export const DEFINITION = /^ {0,3}:[ \t]+(.*)$/
/** A description's next line: indented, and not a description of its own. */
export const DEFINITION_GOES_ON = /^[ \t]{2,}\S/
/** A horizontal rule: `***` or `___`; a line of `-` is text, as `---` marks page settings (LANG-011). */
export const RULE = /^ {0,3}(?:\*(?:[ \t]*\*){2,}|_(?:[ \t]*_){2,})[ \t]*\r?$/
const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/

/** The opening of a code fence, or null. A fence closes on the same mark, at least as long. */
export function fenceOpen(line: string): { mark: string; info: string } | null {
  const m = FENCE.exec(line.replace(/\r$/, ''))
  return m ? { mark: m[1] ?? '', info: (m[2] ?? '').trim() } : null
}
export const fenceCloses = (line: string, mark: string): boolean => {
  const t = line.replace(/^ {0,3}/, '').trimEnd()
  const ch = mark[0] ?? '`'
  return t.length >= mark.length && [...t].every((c) => c === ch)
}

/** A footnote on a line of its own: `[^label]: its text`. */
const FOOTNOTE = /^\[\^([^\]\s]+)\]:\s*(.*)$/

/** Match the existing single-line definition after the caller removes outer whitespace. */
export function footnoteDefinition(line: string): RegExpExecArray | null {
  return FOOTNOTE.exec(line)
}
