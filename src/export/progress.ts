/**
 * Where an export is (EXP-006): getting ready, laying a page out, writing a page, or finishing
 * the file. Each format reports only the steps it truly takes. The listener may hold the work
 * for a moment so the page can repaint.
 */
export type ExportStep =
  | { phase: 'prepare' }
  | { phase: 'measure' | 'write'; page: number; total: number }
  | { phase: 'finish' }

/** Hears each step of an export; a returned promise holds the export until it settles. */
export type ExportProgress = (step: ExportStep) => void | Promise<void>
