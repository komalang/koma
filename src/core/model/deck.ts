/**
 * The deck as the rest of Koma sees it: settings and pages, each page split into its boxes and
 * notes, every part carrying the range of Koma text it came from (RND-011). It is computed from
 * the Koma AST and never edited directly. The types are in `deck-types.ts`.
 */

import { migrationNotesVersion } from '../lang/format/migration-hook'
import type { CustomKomaLayouts } from '../lang/semantics/pages/koma-layouts'
import { textOf } from '../lang/tree'
import { buildKomaDeck } from './deck-build'

export { pageIdentity } from './deck-build'

import type { Document } from './deck-types'

export type {
  Block,
  Box,
  Document,
  Range,
  Slide,
  SlideContent,
} from './deck-types'

/**
 * Builds the deck from Koma text: the Koma AST is read once per revision and the deck is computed from
 * it as a read-only display model (ADR-0014). Given the previous deck, the content of every page
 * whose text and inputs are unchanged is taken from it rather than built again (RND-014).
 */
export function buildDeck(
  text: string,
  previous?: Document,
  options: {
    komaLayouts?: CustomKomaLayouts | undefined
    komaTags?: import('../lang/semantics/koma-tags').KomaTagDeclarations | undefined
    themeDocument?: boolean | undefined
    /** A resolved theme reference whose checked CSS has no animation rules. */
    animationFreeTheme?: string | undefined
    /** Classified source owned by this exact editor revision. */
    komaAnalysis?: import('../lang/parser').SourceAnalysis | undefined
    /** The style sheets the deck's `css:` names, by path, as read from its folder or package. */
    cssFiles?: ReadonlyMap<string, string> | undefined
  } = {},
): Document {
  // The editor and the app each ask for the deck of the same keystroke. A deck is a read-only
  // result of the text and these inputs, and reusing a previous deck never changes it, so the
  // second asker gets the deck the first one built.
  const inputs: DeckInputs = [
    text,
    options.komaLayouts,
    options.komaTags,
    options.themeDocument ?? false,
    options.animationFreeTheme,
    options.cssFiles,
    // Notes on old forms registered since make another deck's findings (LANG-040).
    migrationNotesVersion(),
  ]
  if (last && inputs.every((input, i) => input === last?.inputs[i])) return last.deck
  const deck = buildKomaDeck(
    text,
    previous,
    options.komaLayouts,
    options.komaTags,
    options.themeDocument,
    options.animationFreeTheme,
    options.komaAnalysis,
    options.cssFiles,
    // The decks built just before, as the other asker's, built from its own previous one: their
    // pages serve this build too, so both see the same page as the same content (RND-014, SRC-004).
    recent.filter((deck) => deck !== previous),
  )
  last = { inputs, deck }
  recent = [...recent.slice(1 - RECENT), deck]
  return deck
}

type DeckInputs = readonly unknown[]
/** The deck last built, with what it was built from. */
let last: { inputs: DeckInputs; deck: Document } | undefined
/** How many of the decks built last a build may take pages from, besides its previous one. */
const RECENT = 3
/** The decks built last, the latest last. */
let recent: Document[] = []

/** What a deck is called before it has a file (SLD-010): its `title` setting, else the words of its first title (ADR-0015). */
export function deckTitle(deck: Document): string | undefined {
  const name = deck.frontmatter.title?.trim()
  const title = deck.slides
    .flatMap((slide) => slide.content.boxes)
    .find((box) => box.koma?.tag === 'title')
  return name || (title && textOf(title.node).trim()) || undefined
}

/** The deck as it is presented and exported: without the slides it skips (SLD-008). */
export const shownDeck = (deck: Document): Document =>
  deck.slides.some((slide) => slide.skip)
    ? { ...deck, slides: deck.slides.filter((slide) => !slide.skip) }
    : deck

/** Where slide `index` of the deck is among those shown: itself, or the next one shown (SLD-008). */
export function shownIndex(deck: Document, index: number): number {
  const before = deck.slides.slice(0, index).filter((slide) => !slide.skip).length
  return Math.min(before, Math.max(shownDeck(deck).slides.length - 1, 0))
}

/** Which slide of the deck is shown slide `index`. */
export function deckIndex(deck: Document, index: number): number {
  const shown = deck.slides.flatMap((slide, at) => (slide.skip ? [] : [at]))
  return shown[index] ?? index
}
