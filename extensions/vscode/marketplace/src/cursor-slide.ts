import { buildDeck, type Document, shownIndex } from '@language/core/model/deck'
import { slideAt } from '@language/core/model/position'

let last: { text: string; deck: Document } | undefined

/**
 * The shown slide (as the preview counts them, without `skip: true` pages) that holds the
 * source position `offset`, using Koma's own parser and slide spans (SRC-006): separators inside
 * code fences or speaker notes and the deck's settings block are read as Koma reads them.
 */
export function shownSlideAt(text: string, offset: number): number {
  if (last?.text !== text) last = { text, deck: buildDeck(text, undefined) }
  return shownIndex(last.deck, slideAt(last.deck, offset))
}
