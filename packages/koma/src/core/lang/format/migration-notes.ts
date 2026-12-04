/** The notes registered with the reader (`migration-hook.ts`). */
import type { Finding } from '../core'
import { cssFilesOf, readDeckCss } from '../css/deck-css'
import { legacyPageGridFindings } from '../css/legacy-page-grid'
import { unmatchedPartSelectors } from '../css/part-selectors'
import type { KomaTagDeclarations } from '../semantics/koma-tags'
import type { CustomKomaLayouts } from '../semantics/pages/koma-layouts'
import { registerMigrationNotes } from './migration-hook'

/** Registers the notes; every reader says them from now on. */
export function registerMigrations(): void {
  registerMigrationNotes({
    inlineCss: (source, deckCss) => [
      ...unmatchedPartSelectors(source, deckCss),
      // A grid on `page` is the body's now, and is left out (THM-023).
      ...legacyPageGridFindings(source, deckCss),
    ],
  })
}

/**
 * The notes for a deck built before they were registered: read from its text with the notes now
 * in, so the Problems panel says what a deck built now would. `known` are the findings it holds.
 */
export function lateMigrationFindings(
  text: string,
  known: readonly Finding[],
  options: {
    komaLayouts?: CustomKomaLayouts | undefined
    komaTags?: KomaTagDeclarations | undefined
    cssFiles?: ReadonlyMap<string, string> | undefined
    themeDocument?: boolean
  },
): Finding[] {
  const css = readDeckCss(text)
  const found = [
    ...unmatchedPartSelectors(text, css),
    ...unmatchedPartSelectors(text, cssFilesOf(css), options.cssFiles),
    ...legacyPageGridFindings(text, css),
    ...legacyPageGridFindings(text, cssFilesOf(css), options.cssFiles),
  ]
  // Said once: a deck built with the notes already holds them.
  const key = (f: Finding) => `${f.code}:${f.line}:${f.detail}`
  const held = new Set(known.map(key))
  return found.filter((f) => !held.has(key(f)))
}
