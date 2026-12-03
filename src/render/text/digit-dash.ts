/**
 * A number range or code such as "98.61–98.96" or "2024-11" is one word in a table cell (TBL-002):
 * a dash between two digits is not a place to break. The browser breaks after an en dash, a
 * hyphen or a figure dash, so each run is drawn in a span the table keeps whole. The text itself
 * is unchanged, so copying, PDF and PowerPoint read what was written.
 */

/** A run of digits joined by dashes: hyphen-minus, hyphen, non-breaking hyphen, figure dash, en dash. */
const RUN = /\d[\d.,]*(?:[-‐‑‒–]\d[\d.,]*)+/g

/** The class of the span that keeps a run whole (styled in `slide.css`). */
const DIGIT_RUN = 'koma-digit-run'

/** `escaped` (HTML-escaped text, with no tags) with each digit-dash run kept whole. */
export function keepDigitRuns(escaped: string): string {
  return escaped.replace(RUN, (run) => `<span class="${DIGIT_RUN}">${run}</span>`)
}
