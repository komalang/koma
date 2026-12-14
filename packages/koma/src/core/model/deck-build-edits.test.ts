import fc from 'fast-check'
import { afterEach, expect, it, vi } from 'vitest'
import { projectAst } from '../lang/ast/project'
import { analyzeSource } from '../lang/parser'
import { resolve } from '../lang/text'
import { buildDeck, type Document } from './deck'
import { buildKomaDeck } from './deck-build'

/** Lines a deck is made of, reaching across pages: settings, boundaries, ids, notes, footnotes. */
const PIECES = [
  '===\ntitle: Edits\ntheme: default\n===\n',
  '===\nlayout: outline\npaginate: true\n===\n',
  '+++\n',
  '\n+++\n\n',
  '---\nlayout: content\nclass: dark\n---\n',
  '---\nskip: true\n---\n',
  '[title: A title with $x^2$]\n',
  '[subtitle: Under it]\n',
  '[box #a x=10% y=10% w=20%: First]\n',
  '[box #a: The same id again]\n',
  '[main:\n  - point one[^n]\n  - point ***two***\n]\n',
  '[^n]: A footnote.\n',
  '[col weight=2:\n- left\n]\n',
  '[row:\n  [col: a]\n  [col: b]\n]\n',
  '[unknownTag: kept out]\n',
  '[figure src="a.svg" alt="A":]\n',
  '"""\nWhat to say.\n"""\n',
  '```python\nprint("[box x=1: a]")\n```\n',
  '$$\n\\int_0^1 f\n$$\n',
  'Loose text on the page.\n',
  '; a comment\n',
  '***\n',
  '---\n',
  '[box step=2: later]\n',
  '[title Missing colon]\n',
]

/** What an edit types: characters that open, close or break structure as well as plain ones. */
const TYPED = ['a', ' ', '\n', '[', ']', ':', '+', '=', '-', '#', '*', '"', '`', '^', '$', '/']

const edit = fc.oneof(
  fc.record({
    kind: fc.constant('insert' as const),
    at: fc.nat(),
    typed: fc.constantFrom(...TYPED),
  }),
  fc.record({
    kind: fc.constant('delete' as const),
    at: fc.nat(),
    length: fc.integer({ min: 1, max: 4 }),
  }),
)

type Edit = typeof edit extends fc.Arbitrary<infer T> ? T : never

const apply = (text: string, e: Edit) => {
  const at = text.length ? e.at % (text.length + 1) : 0
  return e.kind === 'insert'
    ? text.slice(0, at) + e.typed + text.slice(at)
    : text.slice(0, at) + text.slice(Math.min(text.length, at + e.length))
}

/** A deck as its readers see it: everything built, nothing that only says how it was made. */
const seen = (deck: Document) => JSON.parse(JSON.stringify(deck))
/**
 * The deck built from nothing: no previous deck, and none of the decks built just before, which
 * `buildDeck` takes pages from and returns again for the same text.
 */
const fresh = (text: string) => buildKomaDeck(text)

afterEach(() => vi.restoreAllMocks())

const rebuildsEqual = fc.property(
  fc.array(fc.constantFrom(...PIECES), { minLength: 1, maxLength: 14 }),
  fc.array(edit, { minLength: 1, maxLength: 12 }),
  (pieces, edits) => {
    let text = pieces.join('')
    let deck = buildDeck(text)
    for (const e of edits) {
      text = apply(text, e)
      const reused = buildDeck(text, deck)
      expect(seen(reused)).toEqual(seen(fresh(text)))
      deck = reused
    }
  },
)

it('RND-014: after every edit, a deck built from the one before equals one built from nothing', () => {
  fc.assert(rebuildsEqual, { numRuns: 120 })
})

it('RND-014, LANG-004: the case where a quoted ] in a one-line element once closed an opener above it', () => {
  fc.assert(rebuildsEqual, {
    seed: -612259482,
    path: '90:35:30:45:32:32:32:34:34:37:36:36:36:36:39:38:37:30:42:32:32:32:31:31',
    endOnFailure: true,
  })
})

it('LANG-013: resolving a projection once gives what resolving a kept copy gives', () => {
  fc.assert(
    fc.property(
      fc.array(fc.constantFrom(...PIECES), { minLength: 1, maxLength: 14 }),
      fc.array(edit, { maxLength: 6 }),
      (pieces, edits) => {
        const text = edits.reduce(apply, pieces.join(''))
        const project = () => projectAst(text, analyzeSource(text).tree)
        const kept = resolve(project())
        expect(resolve(project(), undefined, undefined, true)).toEqual(kept)
      },
    ),
    { numRuns: 120 },
  )
})

const PAGES = `===\ntitle: Reuse\n===\n${Array.from({ length: 6 }, (_, p) => `[title: Page ${p}]\n[main:\n  - point ${p}\n]\n`).join('\n+++\n\n')}`
/** Which pages of `after` were built again rather than taken from `before`. */
const rebuilt = (before: Document, after: Document) =>
  after.slides.flatMap((slide, i) => (slide.content === before.slides[i]?.content ? [] : [i]))

it('RND-014: a character typed in a page builds that page again and takes the others as they were', () => {
  const before = buildDeck(PAGES)
  const at = PAGES.indexOf('point 3') + 'point'.length
  const after = buildDeck(`${PAGES.slice(0, at)}s${PAGES.slice(at)}`, before)
  expect(rebuilt(before, after)).toEqual([3])
})

it('RND-014: a new line builds its page and the pages after it again, whose lines it moved', () => {
  const before = buildDeck(PAGES)
  const at = PAGES.indexOf('point 3') + 'point 3'.length
  const after = buildDeck(`${PAGES.slice(0, at)}\n  - more${PAGES.slice(at)}`, before)
  expect(rebuilt(before, after)).toEqual([3, 4, 5])
})

it('RND-014: a change to the deck settings builds every page again', () => {
  const before = buildDeck(PAGES)
  const after = buildDeck(PAGES.replace('title: Reuse', 'size: 4:3'), before)
  expect(rebuilt(before, after)).toEqual([0, 1, 2, 3, 4, 5])
})

it('RND-014: a deck is built without copying its written tree, which it never resolves again', () => {
  const text = `===\ntitle: Copies\n===\n${'[title: Page]\n[main:\n  - ***one*** point\n]\n+++\n'.repeat(20)}`
  const copy = vi.spyOn(globalThis, 'structuredClone')
  const first = buildDeck(text)
  buildDeck(`${text}[main: one more]\n`, first)
  expect(copy).not.toHaveBeenCalled()
})

it('LANG-013: a projection resolved for keeps is copied once, so it can be resolved again', () => {
  const text = '[title: Kept]\n[unknownTag: out]\n'
  const read = projectAst(text, analyzeSource(text).tree)
  const copy = vi.spyOn(globalThis, 'structuredClone')
  resolve(read)
  expect(copy).toHaveBeenCalledTimes(1)
  resolve(read)
  expect(copy).toHaveBeenCalledTimes(2)
})
