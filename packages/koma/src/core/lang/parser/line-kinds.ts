/** The kinds of line a scan of Koma text says each line is (LANG-002 to LANG-012). */

import type { FindingCode } from '../core'
import type { ScopedBlock } from './scoped-fences'
import type { Tag } from './tag'

export interface At {
  /** The line's index, from 0. */
  index: number
  /** Where the line starts and ends in the file, without its newline. */
  from: number
  to: number
  text: string
}

export type Line = At &
  /** `key: value` in the deck's block or a page's (LANG-020, LANG-021): its value read. */
  (
    | {
        kind: 'setting'
        key: string
        value: string
        /** Where the value is written in the line, quotes and a comment after it included. */
        valueAt: number
        of: 'deck' | 'page'
        problem?: 'bad-setting-line'
      }
    /** A line a settings block may hold that the subset does not read: nesting, a list. */
    | { kind: 'setting-other'; of: 'deck' | 'page' }
    /** The `===` lines around document or page settings (LANG-002). */
    | { kind: 'front'; edge: 'open' | 'close'; of: 'deck' | 'page' }
    /** A blank line before the first page, part of the file's head. */
    | { kind: 'blank' }
    /** `+++` alone or decorated (LANG-003). */
    | { kind: 'page'; bodyWithoutBlank?: true }
    /** Bracket positions are absolute; indentation is not part of a tag. */
    | {
        kind: 'one'
        tag: Tag
        bracket: number
        content: { from: number; to: number }
        close: number
      }
    /** `[tag` alone, closed later on the same page. */
    | {
        kind: 'open'
        tag: Tag
        bracket: number
        content?: { from: number; to: number }
        /** The final physical line of an attribute continuation (LANG-005). */
        tagEnd?: { index: number; to: number }
        /** Written as an element without its `:` (LANG-006): held, reported and not drawn. */
        missing?: true
      }
    | { kind: 'attribute-line' }
    | { kind: 'close'; bracket: number; inline?: true; closesAttributeLine?: true }
    | { kind: 'comment' }
    | { kind: 'blocked'; code: FindingCode; block: ScopedBlock }
    /** Presenter-only source between `"""` marks, kept out of audience output. */
    | { kind: 'notes'; edge: 'open' | 'body' | 'close'; block?: NoteBlock }
    /** A memo between `:::` marks on a page, kept out of every output (LANG-048). */
    | { kind: 'memo'; edge: 'open' | 'body' | 'close'; block?: MemoBlock }
    /** Inside a code fence or a `$$` block, its fence lines too: never structure (LANG-012). */
    | { kind: 'fenced'; fence: 'code' | 'math' }
    /** Raw body of an independent math, code or diagram element. */
    | { kind: 'literal' }
    /**
     * Text; a bracket line that stays text says why (LANG-006). A line that is only a bracketed
     * name keeps that name: it is said only when the name is known, which a theme can decide.
     */
    | { kind: 'text'; finding?: FindingCode; name?: string }
  )

export interface Scan {
  lines: Line[]
  /** The mark of a fence still open at the end, if any. */
  openFence: string | null
}

export interface NoteBlock {
  from: number
  to: number
  body: { from: number; to: number }
  closed: boolean
}

export interface MemoBlock {
  from: number
  to: number
  /** The opening `:::` line, without its line end: where its attributes are written. */
  head: { from: number; to: number }
  body: { from: number; to: number }
  closed: boolean
}
