/**
 * A root sign `√` typed in text, outside maths, before what it takes: it is drawn as the
 * character and the line over what it takes is missing. Maths writes `$\sqrt{…}$` (LANG-011).
 */
export interface RootSign {
  /** Where the sign starts, from the start of the text. */
  from: number
  /** Where what it takes ends. */
  to: number
  /** What it takes, as written in `$\sqrt{…}$`. */
  taken: string
}

/** Maths between `$` and code between backticks, where a `√` is left alone. */
const SPANS = /\$\$[\s\S]*?\$\$|\$(?!\s)[^$\n]*?\$|(`+)[\s\S]*?\1/g
/** A bracketed group, or a run of letters, digits and dots, right after the sign. */
const TAKEN = /^(?:\(([^()\n]+)\)|([\p{L}\p{N}.]+))/u

export function rootSigns(text: string): RootSign[] {
  const skipped: [number, number][] = []
  for (const span of text.matchAll(SPANS)) skipped.push([span.index, span.index + span[0].length])
  const found: RootSign[] = []
  for (let at = text.indexOf('√'); at >= 0; at = text.indexOf('√', at + 1)) {
    if (skipped.some(([from, to]) => from <= at && at < to)) continue
    const taken = TAKEN.exec(text.slice(at + 1))
    if (!taken) continue
    found.push({
      from: at,
      to: at + 1 + taken[0].length,
      taken: (taken[1] ?? taken[2] ?? '').trim(),
    })
  }
  return found
}

/** The maths written for a root sign found in text. */
export const rootSignMaths = (sign: RootSign) => `$\\sqrt{${sign.taken}}$`
