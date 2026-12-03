/**
 * What `koma check` finds in an embedded sample (EMB-001), in the words the app uses (see
 * `wordFinding`). Notes are not shown: `koma check` passes them.
 */

import { wordFinding } from '../core/findings/word-finding'
import type { Finding } from '../core/lang/core'
import { registerMigrations } from '../core/lang/format/migration-notes'
import { readKomaTheme } from '../core/lang/semantics/pages/koma-theme'
import { readText } from '../core/lang/text'
import { shippedThemeSource } from '../core/model/themes/official-themes'
import { DEFAULT_THEME } from '../core/model/themes/theme'
import { sayFinding } from './finding-words'
import type { Locale } from './words'

// The embed says the notes on old forms at once (LANG-040).
registerMigrations()

export interface EmbedDiagnostic {
  level: 'error' | 'warning'
  line?: number
  text: string
}

/** The findings `koma check` reports for this text, read against its official theme. */
export function checkFindings(text: string): Finding[] {
  const name = readText(text).settings.theme ?? DEFAULT_THEME
  const sourceTheme = shippedThemeSource(name)
  const theme = sourceTheme === undefined ? undefined : readKomaTheme(sourceTheme)
  return readText(text, theme?.komaLayouts, theme?.komaTags).findings
}

/** The errors and warnings in the text, worst first, then by line. */
export function diagnose(text: string, locale: Locale): EmbedDiagnostic[] {
  return checkFindings(text)
    .filter(
      (finding): finding is Finding & { level: 'error' | 'warning' } => finding.level !== 'note',
    )
    .sort((a, b) =>
      a.level === b.level ? (a.line ?? 0) - (b.line ?? 0) : a.level === 'error' ? -1 : 1,
    )
    .map((finding) => ({
      level: finding.level,
      ...(finding.line === undefined ? {} : { line: finding.line }),
      text: wordFinding(finding, sayFinding(locale), text),
    }))
}
