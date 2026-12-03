/** Spacing only at admitted top-level boundaries, never inside opaque payload. */
import { type Line, scanLines } from '../../parser/lines'
import type { TextChange } from '../../text'
export function pageSpacing(
  src: string,
  lines: readonly Line[] = scanLines(src).lines,
  only?: number,
): TextChange[] {
  const changes: TextChange[] = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (!line || !(line.kind === 'page' || (line.kind === 'front' && line.edge === 'open')))
      continue
    if (only !== undefined && line.from !== only) continue
    let j = i - 1,
      from = line.from
    while (j >= 0) {
      const before = lines[j]
      // An unclosed fence ends at the page marker, so its trailing empty lines are the margin.
      if (before?.text.trim() !== '' || !['blank', 'text', 'fenced'].includes(before.kind)) break
      from = before.from
      j--
    }
    const previous = lines[j]
    // Extra authored blank lines are kept; formatting adds only a missing separator.
    if (from < line.from) continue
    if (
      previous?.kind === 'blocked' ||
      ((previous?.kind === 'notes' || previous?.kind === 'memo') && previous.edge !== 'close')
    )
      continue
    // The file BOM is not part of the blank lines before its first boundary.
    const fileStart = src.startsWith('\ufeff') ? 1 : 0
    if (from === 0 && line.from > 0) from = fileStart
    // One empty line before every boundary, a page's settings after its marker included.
    const eol = line.text.endsWith('\r') ? '\r\n' : '\n'
    const insert = from <= fileStart ? '' : eol
    if (src.slice(from, line.from) !== insert) changes.push({ from, to: line.from, insert })
  }
  return changes
}
