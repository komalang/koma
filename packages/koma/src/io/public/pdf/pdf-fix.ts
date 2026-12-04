/** A PDF figure the vector drawing cannot cover is reported with what to do about it. */

/**
 * What a page can hold that the vector drawing does not cover, by a stable code, each with
 * its English reason (AST-005). The app shows the same reason in its own language from the
 * messages named `pdfUndrawn` and the code; the command line keeps this English.
 */
export const PDF_UNDRAWN = {
  Path: 'Unsupported PDF path',
  FontMode: 'Unsupported PDF font or text mode',
  AccentedGlyph: 'Unsupported PDF accented glyph',
  Type3TextMode: 'Unsupported PDF Type3 text mode',
  Type3Glyph: 'PDF Type3 glyph is unavailable',
  Type3Paint: 'Unsupported PDF Type3 paint',
  Type3Operation: 'Unsupported PDF Type3 drawing operation: {operation}',
  Glyph: 'PDF glyph is unavailable',
  GlyphOutline: 'PDF glyph outline is unavailable',
  GraphicsState: 'Unsupported PDF graphics state: {key}',
  PathPaint: 'Unsupported PDF path paint',
  TransparencyGroup: 'Unsupported PDF transparency group',
  OptionalContent: 'Unsupported PDF optional content',
  Operation: 'Unsupported PDF drawing operation: {operation}',
  ImageSize: 'PDF image size is unsupported',
  ImageData: 'PDF image data is unavailable',
  ImageIncomplete: 'PDF image data is incomplete',
  ImageKind: 'Unsupported PDF image kind',
} as const

export type PdfUndrawn = keyof typeof PDF_UNDRAWN
export type PdfUndrawnValues = Readonly<Record<string, string | number>>

/** The way out, said with the reason, wherever the figure is reported (AST-005). */
export const PDF_FIGURE_FIX =
  'Koma draws a PDF figure as vectors and cannot draw this page: save the figure as SVG, or as PNG, and use that file'

const fill = (template: string, values: PdfUndrawnValues = {}) =>
  template.replace(/\{(\w+)\}/g, (marker, name: string) =>
    Object.hasOwn(values, name) ? String(values[name]) : marker,
  )

/** A page the vector drawing does not cover: its code and values, and the English reason. */
export class PdfFigureError extends Error {
  constructor(
    readonly code: PdfUndrawn,
    readonly values: PdfUndrawnValues = {},
    readonly fixed = false,
  ) {
    const reason = fill(PDF_UNDRAWN[code], values)
    super(fixed ? `${reason}. ${PDF_FIGURE_FIX}` : reason)
  }
}

/** The error to throw where the drawing meets what it does not cover. */
export const undrawn = (code: PdfUndrawn, values?: PdfUndrawnValues) =>
  new PdfFigureError(code, values)

/** The same failure, now saying what to do; a missing or broken file keeps its own message. */
export function withFix(error: unknown) {
  if (!(error instanceof PdfFigureError) || error.fixed) return error
  return new PdfFigureError(error.code, error.values, true)
}
