import type { Paragraph } from '../paragraphs'
import { pxToPoints } from '../units'

/** The fixed-width face code is set in. */
export const CODE_FACE = 'Noto Sans Mono CJK JP'

/** A bullet symbol as the hexadecimal character code PowerPoint writes in `buChar` (THM-008). */
export const bulletCode = (symbol: string) =>
  (symbol.codePointAt(0) ?? 0x2022).toString(16).toUpperCase().padStart(4, '0')

/** The bullet a definition list's description is given only for its hanging indent (LANG-030). */
export const HANG_MARK = 'E000'

/** The bullet a list drawn with the page's round dot (`disc`) is given, sized after writing. */
export const DISC_MARK = 'E001'

/**
 * PowerPoint's numbering for a CSS counter style, as the page counts a list and the lists inside
 * it (LYT-005): numbers, letters or roman numerals, each followed by a period.
 */
function numberStyle(counter: string | undefined): string {
  const [, upper, kind] = /^(lower|upper)-(alpha|latin|roman)$/.exec(counter ?? '') ?? []
  if (!kind) return 'arabicPeriod'
  return `${kind === 'roman' ? 'roman' : 'alpha'}${upper === 'upper' ? 'Uc' : 'Lc'}Period`
}

/** A paragraph cut where its text breaks a line, as a code block's lines, each a paragraph of its own.
 * A list item keeps its line breaks inside the same paragraph (`softBreakBefore`), so a
 * continuation line shares its item's single bullet and hanging indent (LANG-011).
 */
function linesOf(paragraph: Paragraph): Paragraph[] {
  if (paragraph.list) return [paragraph]
  const lines: Paragraph[] = [{ ...paragraph, runs: [] }]
  for (const run of paragraph.runs) {
    const [head = '', ...rest] = run.text.split('\n')
    lines.at(-1)?.runs.push({ ...run, text: head })
    for (const text of rest) lines.push({ ...paragraph, spaceBefore: 0, runs: [{ ...run, text }] })
  }
  return lines.map((line) => ({
    ...line,
    runs:
      line.runs.length > 0 && line.runs.some((run) => run.text)
        ? line.runs.filter((run) => run.text)
        : [{ text: ' ' }],
  }))
}

/** Splits a list item's runs on `\n`, marking each segment after a break with `softBreakBefore`. */
function splitSoftBreaks(runs: Paragraph['runs']) {
  const out: { run: Paragraph['runs'][number]; softBreak: boolean }[] = []
  let pendingBreak = false
  for (const run of runs) {
    const parts = run.text.split('\n')
    parts.forEach((text, index) => {
      if (index > 0) pendingBreak = true
      if (text) {
        out.push({ run: { ...run, text }, softBreak: pendingBreak })
        pendingBreak = false
      }
    })
  }
  return out.length > 0 ? out : [{ run: { text: ' ' }, softBreak: false }]
}

/**
 * A numbered paragraph whose text starts in bold, italic or struck through, led by an empty plain run. PowerPoint
 * draws a list's number in its first run's look, and the file has no look of the number's own;
 * the page draws the number plain (EXP-002). The run holds a zero-width space, as PowerPoint
 * drops a run with no text.
 */
/** How many paragraphs of the text shape a measured paragraph is written as (EXP-009). */
export const paragraphCount = (paragraph: Paragraph): number => linesOf(paragraph).length

function plainNumber(paragraph: Paragraph): Paragraph {
  const [first] = paragraph.runs
  if (
    paragraph.list !== 'number' ||
    !first ||
    !(
      first.bold ||
      first.italic ||
      first.strike ||
      first.highlight ||
      first.superscript ||
      first.subscript
    )
  ) {
    return paragraph
  }
  const {
    bold,
    italic,
    underline,
    strike,
    highlight,
    link,
    superscript,
    subscript,
    code,
    ...look
  } = first
  return { ...paragraph, runs: [{ ...look, text: '\u200B' }, ...paragraph.runs] }
}

/**
 * PowerPoint's runs for `paragraphs`: each run's look, the paragraph's settings on its first run
 * only, as the file format has them once at the start of a paragraph, and a break after it.
 */
export function textRuns(paragraphs: Paragraph[]) {
  return paragraphs
    .flatMap(linesOf)
    .map(plainNumber)
    .flatMap((paragraph, p, all) => {
      const entries = paragraph.list
        ? splitSoftBreaks(paragraph.runs)
        : paragraph.runs.map((run) => ({ run, softBreak: false }))
      return entries.map(({ run, softBreak }, r) => ({
        text: run.text,
        options: {
          // A reference keeps the size of the text it is in: PowerPoint draws a superscript smaller
          // itself, about as small as the page draws it (LANG-024), as it does in a table cell.
          fontSize: pxToPoints(run.fontSize ?? paragraph.fontSize),
          ...(softBreak ? { softBreakBefore: true } : {}),
          ...(run.superscript ? { superscript: true } : {}),
          ...(run.subscript ? { subscript: true } : {}),
          bold: run.bold ?? false,
          italic: run.italic ?? false,
          ...(run.underline
            ? { underline: { style: 'sng' as const } }
            : // A link is underlined in PowerPoint unless told not to: drawn as it is.
              run.link
              ? { underline: { style: 'none' as const } }
              : {}),
          ...(run.strike ? { strike: 'sngStrike' as const } : {}),
          ...(run.code
            ? { fontFace: CODE_FACE }
            : (run.face ?? paragraph.face)
              ? { fontFace: run.face ?? paragraph.face }
              : {}),
          ...(run.color ? { color: run.color } : {}),
          ...(run.lang ? { lang: run.lang } : {}),
          // Text with classes drawn on a ground, as `.chip`: shaded text (LANG-011).
          ...(run.highlight ? { highlight: run.highlight } : {}),
          ...(run.link ? { hyperlink: { ...run.link } } : {}),
          ...(r === 0 && paragraph.hang !== undefined
            ? {
                // A description hangs at its column: the library writes a hanging indent only
                // with a bullet, so it is given one that is taken out again (LANG-030).
                bullet: {
                  characterCode: HANG_MARK,
                  indent: pxToPoints(paragraph.hang),
                },
                tabStops: [{ position: paragraph.hang / 96 }],
                indentLevel: 0,
                ...(paragraph.align ? { align: paragraph.align } : {}),
                paraSpaceBefore: pxToPoints(paragraph.spaceBefore),
                ...(paragraph.lineHeight ? { lineSpacing: pxToPoints(paragraph.lineHeight) } : {}),
              }
            : r === 0
              ? {
                  bullet: paragraph.list
                    ? {
                        ...(paragraph.list === 'number'
                          ? { type: 'number' as const, style: numberStyle(paragraph.bullet) }
                          : paragraph.bullet
                            ? { characterCode: bulletCode(paragraph.bullet) }
                            : { characterCode: DISC_MARK }),
                        // Its text set in as drawn: the library sets each level in by this again.
                        ...(paragraph.indent && paragraph.indent > 0
                          ? {
                              indent: pxToPoints(paragraph.indent / (paragraph.level + 1)),
                            }
                          : {}),
                      }
                    : false,
                  indentLevel: paragraph.level,
                  ...(paragraph.align ? { align: paragraph.align } : {}),
                  paraSpaceBefore: pxToPoints(paragraph.spaceBefore),
                  ...(paragraph.lineHeight
                    ? { lineSpacing: pxToPoints(paragraph.lineHeight) }
                    : {}),
                }
              : {}),
          breakLine: r === entries.length - 1 && p < all.length - 1,
        },
      }))
    })
}
