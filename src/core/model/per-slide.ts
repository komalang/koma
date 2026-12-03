import type { Document, Range, SlideContent } from './deck'

type Read<T> = (content: SlideContent) => readonly T[]

/** One cache per reader, so each reader runs at most once per slide content. */
const caches = new WeakMap<Read<Range>, WeakMap<SlideContent, readonly Range[]>>()

/**
 * Applies `read` to every slide, master slides too, and shifts what it finds to deck positions.
 * Results are cached per slide content, so after an edit only the changed
 * slide is read again (RND-014). `read` should be a module-level function:
 * a new function each call gets a new, empty cache. The optional observer reports
 * actual cache hits for deterministic work-count checks, without a global counter.
 */
export function perSlide<T extends Range>(
  deck: Document,
  read: Read<T>,
  observeCache?: (hit: boolean) => void,
): T[] {
  let cache = caches.get(read) as WeakMap<SlideContent, readonly T[]> | undefined
  if (!cache) {
    cache = new WeakMap()
    caches.set(read, cache)
  }
  const found: T[] = []
  for (const slide of deck.slides) {
    let items = cache.get(slide.content)
    observeCache?.(items !== undefined)
    if (!items) {
      items = read(slide.content)
      cache.set(slide.content, items)
    }
    for (const item of items) {
      found.push({ ...item, from: item.from + slide.from, to: item.to + slide.from })
    }
  }
  return found
}
