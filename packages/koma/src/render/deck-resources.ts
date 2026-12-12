import type { Document } from '../core/model/deck'
import { loadCharts } from './chart/chart'
import { codeLanguages, loadLanguages } from './code/highlight'
import { loadDiagrams } from './diagram/diagram'

/**
 * Loads what drawing a deck needs beyond its text: its code's languages, its diagrams and its
 * charts (CODE-001, DGM-006, CHT-001). Every view that draws a deck, and every export, loads them
 * here. `arrived`, if given, runs as each part arrives, so a view draws a page again as soon as
 * what it needs is there; the promise settles once all have.
 */
export function loadDeckResources(deck: Document, arrived?: () => void): Promise<void> {
  const parts = [loadLanguages(codeLanguages(deck)), loadDiagrams(deck), loadCharts(deck)]
  if (arrived) for (const part of parts) void part.then(arrived)
  return Promise.all(parts).then(() => undefined)
}
