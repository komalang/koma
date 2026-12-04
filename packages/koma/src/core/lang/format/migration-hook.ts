/**
 * The notes on CSS that selects nothing (LANG-038) and on grids written on `page` (THM-023):
 * loaded after the app's first page (`src/app/controller/later-migrations.ts`) while the command line, the
 * embed and the tests register them at once (`migration-notes.ts`). Until they are registered, the
 * reader says none of them; a deck draws the same either way.
 */

import type { Finding } from '../core'
import type { DeckCss } from '../css/deck-css'

export interface MigrationNotes {
  /** The notes on the deck's own CSS: Markdown names that select nothing, grids on `page`. */
  inlineCss(source: string, deckCss: DeckCss): Finding[]
}

let registered: MigrationNotes | undefined
let version = 0

/** Makes the notes available to every reader from now on. */
export function registerMigrationNotes(notes: MigrationNotes): void {
  registered = notes
  version++
}

/** The registered notes, if any. */
export const migrationNotes = (): MigrationNotes | undefined => registered

/** How many times notes were registered: a deck built before and after differs in its findings. */
export const migrationNotesVersion = (): number => version
