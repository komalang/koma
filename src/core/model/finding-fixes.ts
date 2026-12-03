/** A finding's one source change (LANG-005). */
export interface FindingFix {
  from: number
  to: number
  insert: string
}

/**
 * The fixes `koma check --write` makes, in the order it makes them (CLI-010, FP-029): from the
 * end of the text to its start, a fix taken only when it ends at or before the start of the one
 * made just before it; one that overlaps it is left. Fixes at the same place keep the order they
 * were found in, and a fix found twice is made twice, as the command does.
 */
export function fixesToMake(fixes: readonly FindingFix[]): FindingFix[] {
  const made: FindingFix[] = []
  let floor = Number.POSITIVE_INFINITY
  for (const fix of [...fixes].sort((a, b) => b.from - a.from)) {
    if (fix.to > floor) continue
    made.push(fix)
    floor = fix.from
  }
  return made
}

/** The text with `fixes` made one after another, in the order `fixesToMake` gives them. */
export function makeFixes(text: string, fixes: readonly FindingFix[]): string {
  let out = text
  for (const fix of fixesToMake(fixes))
    out = out.slice(0, fix.from) + fix.insert + out.slice(fix.to)
  return out
}

/**
 * The same fixes as one set of changes on the original text, for an editor that makes them in
 * one step: in order of place, with fixes at the same place in the reverse of the order they are
 * made, so the text comes out as `makeFixes` makes it.
 */
export function fixChanges(fixes: readonly FindingFix[]): FindingFix[] {
  return fixesToMake(fixes).reverse()
}
