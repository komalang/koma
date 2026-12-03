/**
 * Classes on text, `[text]{.chip}` (LANG-011): a class no style sheet names is said, and the text
 * is drawn as it is. The theme's CSS and the deck's `css:` are the style sheets that can draw it.
 */
import * as css from 'css-tree'
import type { Finding } from '../core'
import { parseKomaCss } from '../css/css-syntax'
import { TOKEN } from '../parser/tag'
import { type Node, walk } from '../tree'

const named = new Map<string, ReadonlySet<string>>()

/** The class names a style sheet's selectors name; the sheet's text is remembered. */
export function cssClassNames(sheet: string): ReadonlySet<string> {
  const known = named.get(sheet)
  if (known) return known
  const names = new Set<string>()
  try {
    csstree(parseKomaCss(sheet, { parseValue: false, parseCustomProperty: false }), names)
  } catch {
    // A sheet that cannot be read names nothing; its own findings say why.
  }
  if (named.size > 64) named.clear()
  named.set(sheet, names)
  return names
}

function csstree(ast: css.CssNode, names: Set<string>) {
  css.walk(ast, (node) => {
    if (node.type === 'ClassSelector') names.add(css.ident.decode(node.name))
  })
}

/**
 * `unknown-class` for each class written on text that none of `sheets` names, at the class
 * where it is written. The text keeps its other classes and is drawn as it is.
 */
export function unknownTextClasses(
  tree: Node,
  source: string,
  sheets: readonly string[],
): Finding[] {
  const known = new Set([
    'underline',
    'primary',
    ...sheets.flatMap((sheet) => [...cssClassNames(sheet)]),
  ])
  const lineAt = lineFinder(source)
  return writtenTextClasses(tree, source).flatMap(({ name, range }) =>
    known.has(name)
      ? []
      : [
          {
            level: 'warning',
            code: 'unknown-class',
            line: lineAt(range.from),
            range,
            detail: name,
          },
        ],
  )
}

function writtenTextClasses(tree: Node, source: string) {
  const classes: { name: string; range: { from: number; to: number } }[] = []
  walk(tree, (n) => {
    if (n.head !== 'span') return undefined
    if (!n.at?.body || source[n.at.from] !== '[') return undefined
    const from = n.at.body.to + 2
    const attributes = source.slice(from, n.at.to - 1)
    for (const token of attributes.matchAll(TOKEN)) {
      if (!token[0].startsWith('.')) continue
      const name = token[0].slice(1)
      const start = from + token.index
      const range = { from: start, to: start + token[0].length }
      classes.push({ name, range })
    }
    return undefined
  })
  return classes
}

/** The 1-based line of an offset, the line starts found once for the source. */
function lineFinder(source: string): (offset: number) => number {
  let starts: number[] | undefined
  return (offset) => {
    if (!starts) {
      starts = [0]
      for (let i = source.indexOf('\n'); i >= 0; i = source.indexOf('\n', i + 1)) starts.push(i + 1)
    }
    // The last line start at or before the offset; a newline at the offset is still its line.
    let low = 0
    let high = starts.length - 1
    while (low < high) {
      const mid = (low + high + 1) >> 1
      if ((starts[mid] as number) <= offset) low = mid
      else high = mid - 1
    }
    return low + 1
  }
}
