/**
 * The language as a library (REL-004): what the package `@komalang/koma` exports for programs,
 * on the language core alone. Nothing here draws or touches files. Its declared surface is
 * `packages/koma/index.d.ts`, which `src/koma.test.ts` holds to this module.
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

/**
 * What the linter finds (CLI-003): the one entry point for diagnostics, syntax and meaning
 * alike, read through the Koma AST once. An official theme the source names is read as the app
 * reads it.
 */
export function lint(source: string): Finding[] {
  const written = readWritten(source)
  const sourceTheme = shippedThemeSource(written.settings.theme ?? DEFAULT_THEME)
  const official = sourceTheme === undefined ? undefined : readKomaTheme(sourceTheme)
  return resolve(written, official?.komaLayouts, official?.komaTags, true).findings
}

/** The standard form of a source (LANG-019, CLI-004); what it cannot format safely is kept. */
export function format(source: string): string {
  return applyChanges(source, formatKoma(source).changes)
}
