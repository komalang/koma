import { readText as readKoma } from '../core/lang/text'
import { shippedThemeSource } from '../core/model/themes/official-themes'
import { SHIPPED_THEMES } from '../core/model/themes/theme'

/**
 * CLI-013: why koma cannot draw a deck with the theme it names, if it cannot. A deck names a
 * theme koma carries, or a theme folder beside it; any other name is refused with how to bring
 * the theme along.
 */
export function missingTheme(verb: string, file: string, text: string): string | undefined {
  const named = readKoma(text).settings.theme?.trim()
  if (!named || /[/\\]/.test(named) || shippedThemeSource(named) !== undefined) return undefined
  return `koma ${verb}: ${file} names the theme ${named}, which koma does not carry (it carries ${SHIPPED_THEMES.join(', ')}). Put the theme's files beside the document and name their folder in theme: (koma theme copy <theme.koma> -o themes/${named}), or use a .komadoc that carries the theme.`
}

/** The same refusal as an error the command line reports as no theme (exit 2). */
export class ThemeMissing extends Error {
  readonly code = 'no-theme'
}
