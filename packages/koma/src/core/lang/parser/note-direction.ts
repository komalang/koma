/**
 * `[[…]]` on one line, not empty: what is inside may hold single brackets and escapes but not
 * `]]`. A backslash before the first bracket, or code, keeps it as text (LANG-004).
 */
const direction = /\[\[((?:[^\]\\\r\n]|\\[^\r\n]|\](?!\]))+)\]\]/y

/** The authored range and the trimmed label range (LANG-004). */
export function matchNoteDirection(text: string, from: number) {
  direction.lastIndex = from
  const match = direction.exec(text)
  const inside = match?.[1]
  if (!match || !inside?.trim()) return undefined
  return {
    from,
    to: from + match[0].length,
    labelFrom: from + 2 + inside.length - inside.trimStart().length,
    labelTo: from + 2 + inside.trimEnd().length,
  }
}
