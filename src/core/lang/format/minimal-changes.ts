import type { TextChange } from '../text'

/** Editor positions use UTF-16; keep an authored surrogate pair inside one range. */
function insidePair(text: string, at: number): boolean {
  const before = text.charCodeAt(at - 1),
    after = text.charCodeAt(at)
  return before >= 0xd800 && before <= 0xdbff && after >= 0xdc00 && after <= 0xdfff
}

/**
 * The formatter's changes as editor edits (LANG-019, VSC-001, CLI-018): adjacent changes share
 * one range, so no two edits overlap, and each is trimmed to the characters that differ.
 */
export function minimalChanges(source: string, changes: readonly TextChange[]): TextChange[] {
  const joined: TextChange[] = []
  for (const change of changes) {
    const previous = joined.at(-1)
    if (previous && previous.to === change.from) {
      previous.to = change.to
      previous.insert += change.insert
    } else joined.push({ ...change })
  }
  return joined.flatMap(({ from, to, insert }) => {
    let start = 0
    while (from + start < to && start < insert.length && source[from + start] === insert[start])
      start++
    if (insidePair(source, from + start) || insidePair(insert, start)) start--
    let end = 0
    while (
      to - end > from + start &&
      insert.length - end > start &&
      source[to - end - 1] === insert[insert.length - end - 1]
    )
      end++
    if (insidePair(source, to - end) || insidePair(insert, insert.length - end)) end--
    return from + start === to - end && start === insert.length - end
      ? []
      : [{ from: from + start, to: to - end, insert: insert.slice(start, insert.length - end) }]
  })
}
