/**
 * Which page of a deck was being looked at, written so it can be found again after the deck was
 * read afresh, even with pages added or removed before it (SLD-023). A page is known by its own
 * id when it has one, by its text, and by the text of the pages beside it; when none of them is
 * left, by its place, the nearest page that is still there.
 */
import { text as attribute } from '../lang/tree'
import type { Slide } from './deck-types'

export interface PageAnchor {
  /** Where the page was, counted from 0. */
  index: number
  /** A short digest of the page's own text. */
  page: string
  /** The digest of the page before it, when there is one. */
  before?: string
  /** The digest of the page after it, when there is one. */
  after?: string
  /** The page's own id, when it names one (`#name` links to it, LANG-024). */
  id?: string
}

/** FNV-1a over the UTF-16 units, with the length: equal texts give equal digests. */
function digest(value: string): string {
  let hash = 0x811c9dc5
  for (let at = 0; at < value.length; at++) {
    hash ^= value.charCodeAt(at)
    hash = Math.imul(hash, 0x01000193)
  }
  return `${(hash >>> 0).toString(36)}.${value.length.toString(36)}`
}

/** The text a page was written as: its whole authored range when known. */
const pageText = (source: string, slide: Slide) => {
  const range = slide.source ?? slide
  return source.slice(range.from, range.to)
}

/** The digest of each page of `slides`, read from `source`. */
export function pageDigests(source: string, slides: readonly Slide[]): string[] {
  return slides.map((slide) => digest(pageText(source, slide)))
}

const pageId = (slide: Slide | undefined) => {
  const root = slide?.content.root
  return root ? attribute(root, 'id') : undefined
}

/** What finds page `index` of `slides` again; none when there is no such page. */
export function anchorOf(
  source: string,
  slides: readonly Slide[],
  index: number,
  digests = pageDigests(source, slides),
): PageAnchor | undefined {
  const page = digests[index]
  if (page === undefined) return undefined
  const before = digests[index - 1],
    after = digests[index + 1],
    id = pageId(slides[index])
  return {
    index,
    page,
    ...(before !== undefined ? { before } : {}),
    ...(after !== undefined ? { after } : {}),
    ...(id ? { id } : {}),
  }
}

/** Of the places where `digests` holds `value`, the one nearest `near`; -1 when it holds none. */
function nearest(digests: readonly string[], value: string, near: number): number {
  let found = -1
  for (const [at, each] of digests.entries())
    if (each === value && (found < 0 || Math.abs(at - near) < Math.abs(found - near))) found = at
  return found
}

/**
 * The page of `slides` that `anchor` names: the page with its id, else the same text nearest its
 * old place, else the page after the one that was before it or before the one that was after
 * it, else the nearest page to its old place. 0 for a deck with no pages.
 */
export function findAnchoredPage(
  source: string,
  slides: readonly Slide[],
  anchor: PageAnchor,
  digests = pageDigests(source, slides),
): number {
  const last = slides.length - 1
  if (last < 0) return 0
  const clamp = (index: number) => Math.min(Math.max(index, 0), last)
  if (anchor.id) {
    const named = slides.findIndex((slide) => pageId(slide) === anchor.id)
    if (named >= 0) return named
  }
  const same = nearest(digests, anchor.page, anchor.index)
  if (same >= 0) return same
  if (anchor.before !== undefined) {
    const before = nearest(digests, anchor.before, anchor.index - 1)
    if (before >= 0) return clamp(before + 1)
  }
  if (anchor.after !== undefined) {
    const after = nearest(digests, anchor.after, anchor.index + 1)
    if (after >= 0) return clamp(after - 1)
  }
  return clamp(anchor.index)
}

/** A remembered anchor is only a hint: anything malformed is dropped, never trusted. */
export function asPageAnchor(value: unknown): PageAnchor | undefined {
  if (!value || typeof value !== 'object') return undefined
  const kept = value as Record<string, unknown>
  const index = kept.index
  if (typeof index !== 'number' || !Number.isSafeInteger(index) || index < 0) return undefined
  if (typeof kept.page !== 'string') return undefined
  const optional = (key: string) =>
    typeof kept[key] === 'string' ? (kept[key] as string) : undefined
  const before = optional('before'),
    after = optional('after'),
    id = optional('id')
  return {
    index,
    page: kept.page,
    ...(before !== undefined ? { before } : {}),
    ...(after !== undefined ? { after } : {}),
    ...(id ? { id } : {}),
  }
}
