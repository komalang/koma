import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { readText } from '../text'
import { isNode, type Node, walk } from '../tree'

/** Every deck under `dir`. */
const decks = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? decks(path) : name.endsWith('.koma') ? [path] : []
  })

/**
 * LANG-011: the decks under `roots` whose braces must not be read as text with classes. The
 * guide's sample of labels, the specification's sample of inline markup and the worksheet's
 * fill-in blanks (and the site's copy of the worksheet) are the decks written with them.
 */
export const bracedDecks = (roots: string[]): [string, string][] =>
  roots
    .flatMap(decks)
    .filter(
      (path) =>
        !path.includes('guide-labels') &&
        !path.includes('spec-inline') &&
        !path.includes('examples/worksheet/') &&
        !path.includes('samples/example-worksheet.'),
    )
    .map((path): [string, string] => [path, readFileSync(path, 'utf8')])

/** The text with classes a deck reads: none is expected. */
export function classedSpans(source: string): Node[] {
  const spans: Node[] = []
  walk(readText(source).tree, (n) => {
    if (isNode(n) && n.head === 'span') spans.push(n)
    return undefined
  })
  return spans
}
