/**
 * Language Server positions (CLI-018): a zero-based line and a character counted in UTF-16 code
 * units, as JavaScript strings count them. A line ends at LF, CRLF or a lone CR. A byte order mark
 * the editor keeps in its text stands before the source the language core reads, on line 0.
 */

export interface LspPosition {
  line: number
  character: number
}

export interface LspRange {
  start: LspPosition
  end: LspPosition
}

/** Positions over `text`, which starts `shift` characters into the editor's first line. */
export function lineIndex(text: string, shift = 0) {
  const starts = [0]
  for (let at = 0; at < text.length; at++) {
    const code = text.charCodeAt(at)
    if (code === 13) {
      if (text.charCodeAt(at + 1) === 10) at++
      starts.push(at + 1)
    } else if (code === 10) starts.push(at + 1)
  }
  const startOf = (line: number) => starts[line] ?? text.length
  /** Where a line's own text ends, before its line break. */
  const endOf = (line: number) => {
    const next = starts[line + 1]
    if (next === undefined) return text.length
    return text[next - 1] === '\n' && text[next - 2] === '\r' && next - 2 >= startOf(line)
      ? next - 2
      : next - 1
  }
  const lineAt = (offset: number) => {
    let lo = 0
    let hi = starts.length
    while (lo + 1 < hi) {
      const middle = (lo + hi) >>> 1
      if (startOf(middle) <= offset) lo = middle
      else hi = middle
    }
    return lo
  }
  const position = (offset: number): LspPosition => {
    const at = Math.max(0, Math.min(text.length, offset))
    const line = lineAt(at)
    return { line, character: Math.min(at, endOf(line)) - startOf(line) + (line === 0 ? shift : 0) }
  }
  return {
    lines: starts.length,
    position,
    range: (from: number, to: number): LspRange => ({ start: position(from), end: position(to) }),
    /** The whole of a line, without its line break. */
    lineRange: (line: number): LspRange => {
      const at = Math.max(0, Math.min(starts.length - 1, line))
      return { start: position(startOf(at)), end: position(endOf(at)) }
    },
    /** The source offset of an editor position; past the end of a line is its end (LSP 3.17). */
    offset: ({ line, character }: LspPosition): number => {
      if (line < 0) return 0
      if (line >= starts.length) return text.length
      const from = startOf(line)
      const inside = Math.max(0, character - (line === 0 ? shift : 0))
      return Math.min(from + inside, endOf(line))
    },
  }
}

export type LineIndex = ReturnType<typeof lineIndex>
