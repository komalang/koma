/**
 * The names Shiki shows for its languages (FP-015), for the format pane's language field. Kept
 * apart from `highlight.ts` so Shiki's list of languages is fetched with the pane's fields, not
 * with the app's first script.
 */
import { bundledLanguagesInfo } from 'shiki/langs'

/** The name Shiki shows for a language id or alias (`cpp` is "C++"), or the id when unknown. */
export function codeLanguageName(language: string): string {
  const info = bundledLanguagesInfo.find(
    (entry) => entry.id === language || entry.aliases?.includes(language),
  )
  return info?.name ?? language
}
