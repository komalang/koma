import type { Point as UnistPoint, Position as UnistPosition } from 'unist'

/**
 * A unist point (KAST-002) whose offset is always present: UTF-16 code units in the exact parser
 * input, 0-based; line and column are 1-based.
 */
export interface Point extends UnistPoint {
  offset: number
}

/** A unist position (KAST-002) over the exact parser input, half-open. */
export interface Position extends UnistPosition {
  start: Point
  end: Point
}

/** Build once per source; offsets inside CRLF remain on the preceding line. */
export function positionIndex(
  source: string,
  scanned?: readonly { index: number; from: number; to: number }[],
) {
  const starts = [0]
  // The scanner already covers each physical LF line, including the terminal empty line.
  // CR input keeps the general index because scanner and unist use different CR-only rules.
  let reuse = !!scanned?.length && !source.includes('\r') && scanned.at(-1)?.to === source.length
  if (reuse && scanned)
    for (const line of scanned) {
      if (line.index === starts.length && source[line.from - 1] === '\n') starts.push(line.from)
      else if (starts[line.index] !== line.from) {
        reuse = false
        break
      }
    }
  if (!reuse) starts.length = 1
  for (let at = 0; !reuse && at < source.length; at++) {
    if (source[at] === '\r') {
      if (source[at + 1] === '\n') at++
      starts.push(at + 1)
    } else if (source[at] === '\n') starts.push(at + 1)
  }
  const point = (offset: number): Point => {
    if (!Number.isInteger(offset) || offset < 0 || offset > source.length)
      throw RangeError('Source offset is outside the input')
    let lo = 0
    let hi = starts.length
    while (lo + 1 < hi) {
      const middle = (lo + hi) >>> 1
      if ((starts[middle] ?? Infinity) <= offset) lo = middle
      else hi = middle
    }
    return { line: lo + 1, column: offset - (starts[lo] ?? 0) + 1, offset }
  }
  return {
    point,
    range(from: number, to: number): Position {
      if (from > to) throw RangeError('Source range is reversed')
      return { start: point(from), end: point(to) }
    },
  }
}
