/**
 * The order an explicit format writes a tag's words in (FMT-009): the selector (name, `#id`,
 * `.classes`), then `id=` and `class=`, `x y w h r z`, the other known attributes in the order of
 * the table below, and last the attributes Koma does not know, in the order they were written.
 * Only the place of each word changes; every word is kept as written.
 *
 * A tag is left in its written order when moving a word could change what it says: a key written
 * twice (the first counts, LANG-004; `#id` and `id=`, `.class` and `class=` count as the same key),
 * a bare word, or a `name=` or `role=` that the reader sets apart from the other attributes.
 */

import { ATTRIBUTE_ASSIGNMENT } from './tag'

/**
 * Known attributes in the order an explicit format writes them (FMT-009). This is also the list of
 * the language's attributes: one missing here is said as `unknown-attribute` (LANG-004).
 */
export const ATTRIBUTE_ORDER: readonly string[] = [
  'id',
  'class',
  'x',
  'y',
  'w',
  'h',
  'rotate',
  'z',
  'slot',
  'src',
  'alt',
  'crop',
  'lang',
  'language',
  'widths',
  'type',
  'radius',
  'f',
  'labels',
  'domain',
  'range',
  'baseline',
  'fill',
  'fill-opacity',
  'stroke',
  'x-title',
  'y-title',
  'legend',
  'points',
  'x1',
  'y1',
  'x2',
  'y2',
  'from',
  'from-side',
  'from-at',
  'to',
  'to-side',
  'to-at',
  'route',
  'arrow',
  'label-at',
  'label-side',
  'weight',
  'marker',
  'dir',
  'step',
  'step-effect',
  'step-items',
  'style',
]

const RANK = new Map(ATTRIBUTE_ORDER.map((key, rank) => [key, rank]))

/** Where `key` comes in FMT-009's order: an unknown attribute after every known one. */
export const attributeRank = (key: string): number => RANK.get(key) ?? ATTRIBUTE_ORDER.length
const RESERVED = new Set(['name', 'role'])

/**
 * A tag's words in the order an explicit format writes them (FMT-009): `words[0]` is the
 * selector and stays first. Returns `words` itself when the tag keeps its written order.
 */
export function orderTagWords(words: readonly string[]): readonly string[] {
  const [selector, ...rest] = words
  if (selector === undefined || rest.length < 2) return words
  const keys: string[] = []
  for (const word of rest) {
    const key = ATTRIBUTE_ASSIGNMENT.exec(word)?.[1]
    if (key === undefined || RESERVED.has(key)) return words
    keys.push(key)
  }
  // The selector's own `#id` and `.class` are the same keys as `id=` and `class=`.
  const bare = selector.replace(/^"(?:\\.|[^"\\])*"/u, '')
  const seen = new Set<string>()
  if (bare.includes('#')) seen.add('id')
  if (bare.includes('.')) seen.add('class')
  for (const key of keys) {
    if (seen.has(key)) return words
    seen.add(key)
  }
  const rank = attributeRank
  const ordered = rest
    .map((word, at) => ({ word, at, rank: rank(keys[at] ?? '') }))
    .sort((a, b) => a.rank - b.rank || a.at - b.at)
    .map(({ word }) => word)
  return ordered.every((word, at) => word === rest[at]) ? words : [selector, ...ordered]
}
