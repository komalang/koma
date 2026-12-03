/** The line details needed here, without depending on the scanner that uses this module. */
interface PayloadLine {
  from: number
  text: string
  kind: string
  inline?: boolean
}

/** Leading ASCII spaces up to depth × 2 belong to Koma structure; all excess is payload. */
export function payloadMargin(text: string, depth: number): number {
  const maximum = Math.max(0, depth * 2)
  let count = 0
  while (count < maximum && text[count] === ' ') count++
  return count
}

/** Raw line start → structural prefix length, using the canonical scanner's nesting only. */
export function payloadMargins(lines: readonly PayloadLine[]): ReadonlyMap<number, number> {
  const margins = new Map<number, number>()
  let depth = 0
  for (const line of lines) {
    if (line.kind === 'close' && !line.inline) depth = Math.max(0, depth - 1)
    if (line.kind === 'page') depth = 0
    if (
      line.kind === 'text' ||
      line.kind === 'comment' ||
      line.kind === 'literal' ||
      line.kind === 'fenced' ||
      (line.kind === 'close' && line.inline)
    )
      margins.set(line.from, payloadMargin(line.text, depth))
    if (line.kind === 'close' && line.inline) depth = Math.max(0, depth - 1)
    if (line.kind === 'open') depth++
  }
  return margins
}
