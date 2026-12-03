export interface TextChange {
  from: number
  to: number
  insert: string
}
const insidePair = (text: string, at: number) =>
  text.charCodeAt(at - 1) >= 0xd800 &&
  text.charCodeAt(at - 1) <= 0xdbff &&
  text.charCodeAt(at) >= 0xdc00 &&
  text.charCodeAt(at) <= 0xdfff

/** Smallest single replacement, widened only to avoid splitting a UTF-16 surrogate pair. */
export function changeBetween(before: string, after: string): TextChange | null {
  if (before === after) return null
  const shorter = Math.min(before.length, after.length)
  let start = 0
  while (start < shorter && before.charCodeAt(start) === after.charCodeAt(start)) start++
  if (insidePair(before, start) || insidePair(after, start)) start--
  let end = 0
  while (
    end < shorter - start &&
    before.charCodeAt(before.length - 1 - end) === after.charCodeAt(after.length - 1 - end)
  )
    end++
  if (insidePair(before, before.length - end) || insidePair(after, after.length - end)) end--
  return { from: start, to: before.length - end, insert: after.slice(start, after.length - end) }
}
