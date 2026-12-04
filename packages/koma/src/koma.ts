/**
 * The language as a library (REL-004): what the package `@komalang/koma` exports for programs,
 * on the language core alone. Nothing here draws or touches files. Its declared surface is
 * `packages/koma/index.d.ts`, which `packages/koma/src/koma.test.ts` holds to this module.
 */

import type { AstDocument } from './core/lang/ast/tree'
import type { Finding } from './core/lang/core'
import { applyChanges, formatKoma } from './core/lang/format'
import { registerMigrations } from './core/lang/format/migration-notes'
import { parseKoma } from './core/lang/parser'
import { readKomaTheme } from './core/lang/semantics/pages/koma-theme'
import { readWritten, resolve } from './core/lang/text'
import { shippedThemeSource } from './core/model/themes/official-themes'
import { DEFAULT_THEME } from './core/model/themes/theme'

export { AST_VERSION } from './core/lang/ast/tree'

// The library says the notes on old forms at once (LANG-040).
registerMigrations()

/** The Koma AST of a source (CLI-011, KAST-001): a unist tree with source positions. */
export function parse(source: string): AstDocument {
  return parseKoma(source)
}

/** How `lint` reads a source: with an external theme given as text instead of the one it names. */
export interface LintOptions {
  /**
   * The text of a `theme.koma` the caller has read, whose layouts, tags and frames the source is
   * checked against, as the app does with a local theme. Nothing is read from disk.
   */
  themeSource?: string
}

/**
 * What the linter finds (CLI-003): the one entry point for diagnostics, syntax and meaning
 * alike, read through the Koma AST once. With `themeSource` the source is read against that
 * theme; otherwise an official theme the source names is read as the app reads it.
 */
export function lint(source: string, options: LintOptions = {}): Finding[] {
  const written = readWritten(source)
  const themeSource =
    options.themeSource ?? shippedThemeSource(written.settings.theme ?? DEFAULT_THEME)
  const theme = themeSource === undefined ? undefined : readKomaTheme(themeSource)
  return resolve(written, theme?.komaLayouts, theme?.komaTags, true).findings
}

/** The standard form of a source (LANG-019, CLI-004); what it cannot format safely is kept. */
export function format(source: string): string {
  return applyChanges(source, formatKoma(source).changes)
}

/** What formatting a source would change, as an editor applies it in one step (LANG-019). */
export interface FormatEdits {
  /** Disjoint changes in source order, in UTF-16 offsets of the source given. */
  changes: { from: number; to: number; insert: string }[]
  /** What was left as written because it does not read as structure. */
  skipped: Finding[]
  /** Whether settings, a reserved block or notes that cannot be read were among them. */
  held: boolean
}

/**
 * The changes `format` makes, for an editor to apply as one undoable step: the whole source, or
 * only the structure a selection (UTF-16 offsets) touches, as KomaDocs' Tidy does (LANG-019).
 */
export function formatEdits(source: string, selection?: { from: number; to: number }): FormatEdits {
  const done = formatKoma(
    source,
    selection === undefined ? undefined : { from: selection.from, to: selection.to },
  )
  return {
    changes: done.changes.map(({ from, to, insert }) => ({ from, to, insert })),
    skipped: [...done.skipped],
    held: done.held,
  }
}
