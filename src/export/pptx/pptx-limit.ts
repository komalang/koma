/**
 * Something on a page that an editable PowerPoint file cannot hold as it is drawn. The export
 * is refused rather than written with a substitute look (CLI-007): the command line ends it as
 * `incomplete` and the app says which page, what, and to export HTML or PDF instead.
 */
export class PptxLimitError extends Error {
  readonly code = 'pptx-limit'
  constructor(
    /** The page it is on, counted from 1. */
    readonly page: number,
    /** What cannot be held, in a few words: "a picture inside a column", "CSS animation". */
    readonly what: string,
    /** The format that keeps it. */
    readonly keep: 'HTML' | 'HTML or PDF' = 'HTML or PDF',
  ) {
    super(`PowerPoint cannot hold page ${page}: ${what}. Use ${keep}.`)
    this.name = 'PptxLimitError'
  }
}

/** Whether a value thrown by the export is a PowerPoint limit, also after crossing a page. */
export function isPptxLimit(error: unknown): error is PptxLimitError {
  return (
    error instanceof PptxLimitError ||
    (typeof error === 'object' &&
      error !== null &&
      (error as { code?: unknown }).code === 'pptx-limit')
  )
}
