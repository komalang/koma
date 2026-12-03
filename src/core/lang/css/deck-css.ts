/**
 * The deck's CSS (LANG-002): the `css:` setting between the deck's `===` lines. Its value is read
 * by its YAML form, never guessed from what it says:
 *
 * - a literal block (`css: |`) is a style sheet written in the deck;
 * - a one-line string ending in `.css` is the path of a style sheet in the deck's folder;
 * - a list holds either, applied in the order written.
 *
 * Any other value is not applied and is said (`bad-value`). Paths are relative, inside the deck's
 * folder; a URL, an absolute path or a step out of the folder is refused here, and the files
 * themselves are admitted where they are read, as pictures are.
 */
import { isAlias, isScalar, isSeq, parseDocument, Scalar, type Node as YamlNode } from 'yaml'
import { lineFeeds } from '../format/line-feeds'
import { type Line, scanLines } from '../parser/lines'
import { PAGE_RULE } from '../parser/scoped-fences'
import { deckBlock, scanYamlSources } from '../parser/yaml-blocks'

interface Span {
  from: number
  to: number
}

/** A style sheet written in the deck, and where each of its lines is in the deck's text. */
export interface InlineDeckCss {
  kind: 'inline'
  css: string
  /** The source span of the value, from its first line to its last. */
  range: Span
  /** Where each line of `css` starts in the deck's text, when the lines map one to one. */
  lines?: number[]
}

/** A style sheet in the deck's folder, by its relative path. */
export interface DeckCssFile {
  kind: 'file'
  path: string
  range: Span
}

type DeckCssPiece = InlineDeckCss | DeckCssFile

export interface DeckCss {
  pieces: DeckCssPiece[]
  /** The `css:` key's line (1-based) and span, when the deck writes one. */
  line?: number
  range?: Span
  /** Set when the value is not a form `css:` takes; nothing is then applied. */
  invalid?: boolean
  /** A folder theme may use declarations from this document's CSS. */
  externalTheme?: true
}

/**
 * The path `css:` names, as a path in the deck's folder: one line ending in `.css`, relative, with
 * `/` between folders. A URL, an absolute path, a `\\`, an empty part or a `..` is not one; `./`
 * parts are dropped.
 */
export function deckCssPath(value: string): string | undefined {
  const path = value.trim()
  if (value.includes('\n') || !/\.css$/i.test(path)) return undefined
  if (/^[a-z][a-z0-9+.-]*:/i.test(path) || path.startsWith('/') || path.includes('\\'))
    return undefined
  const parts = path.split('/').filter((part) => part !== '.')
  if (parts.some((part) => part === '' || part === '..')) return undefined
  return parts.join('/')
}

function inline(node: Scalar, body: string, base: number): InlineDeckCss | undefined {
  if (node.type !== Scalar.BLOCK_LITERAL || typeof node.value !== 'string' || !node.range)
    return undefined
  const [start, , end] = node.range
  const css = node.value
  // The lines after the `|` header, as written: their indentation is structure, the rest CSS.
  const headerEnd = body.indexOf('\n', start)
  const lines: number[] = []
  if (headerEnd >= 0 && headerEnd < end) {
    const written = body.slice(headerEnd + 1, end).split('\n')
    const indent = Math.min(
      ...written.filter((l) => l.trim()).map((l) => /^ */.exec(l)?.[0].length ?? 0),
    )
    let at = headerEnd + 1
    const values = css.replace(/\n$/, '').split('\n')
    for (let k = 0; k < values.length; k++) {
      const raw = (written[k] ?? '').replace(/\r$/, '')
      const content = raw.trim() ? raw.slice(indent) : ''
      if (content !== (values[k] ?? '')) {
        lines.length = 0
        break
      }
      lines.push(base + at + (raw.trim() ? indent : 0))
      at += (written[k] ?? '').length + 1
    }
  }
  return {
    kind: 'inline',
    css,
    range: { from: base + start, to: base + end },
    ...(lines.length ? { lines } : {}),
  }
}

function piece(node: YamlNode | null | undefined, body: string, base: number) {
  if (!isScalar(node) || !node.range) return undefined
  const written = inline(node, body, base)
  if (written) return written
  const path =
    typeof node.value === 'string' && node.type !== Scalar.BLOCK_FOLDED
      ? deckCssPath(node.value)
      : undefined
  return path === undefined
    ? undefined
    : {
        kind: 'file' as const,
        path,
        range: { from: base + node.range[0], to: base + node.range[1] },
      }
}

/**
 * The text before the first page's `+++` line. The deck's settings block is written before any
 * page, and no line there is read by what comes after a page line, so it reads there as in the
 * whole text: typing on a page need not read every page again to find the deck's CSS (SRC-004).
 */
function beforeFirstPage(source: string): string {
  const text = lineFeeds(source)
  for (let from = 0; from < text.length; ) {
    const end = text.indexOf('\n', from)
    const to = end < 0 ? text.length : end
    if (PAGE_RULE.test(text.slice(from, to))) return text.slice(0, from)
    from = to + 1
  }
  return text
}

/** The deck's CSS as its `css:` setting writes it (LANG-002). */
export function readDeckCss(
  source: string,
  lines: readonly Line[] = scanLines(beforeFirstPage(source)).lines,
): DeckCss {
  return readDeckCssIn(source, deckBlock(scanYamlSources(source.length, lines)))
}

/** The deck's CSS in a deck settings block whose YAML spans `block`, the `===` lines left out. */
export function readDeckCssIn(source: string, block: Span | undefined): DeckCss {
  if (!block) return { pieces: [] }
  const body = source.slice(block.from, block.to)
  if (!/^css[ \t]*:/m.test(body)) return { pieces: [] }
  const document = parseDocument(body, { version: '1.2', schema: 'core', uniqueKeys: false })
  if (document.errors.length || !document.contents || !('items' in document.contents))
    return { pieces: [] }
  const items = (document.contents as { items: unknown[] }).items
  const pair = items.find(
    (item): item is { key: YamlNode; value: YamlNode | null } =>
      !!item &&
      typeof item === 'object' &&
      'key' in item &&
      isScalar((item as { key: unknown }).key) &&
      ((item as { key: Scalar }).key.value as unknown) === 'css',
  )
  if (!pair || !isScalar(pair.key) || !pair.key.range) return { pieces: [] }
  const theme = document.get('theme')
  const externalTheme =
    isAlias(document.get('theme', true)) || (typeof theme === 'string' && /[/\\]/u.test(theme))
  const themeScope = externalTheme ? { externalTheme: true as const } : {}
  const keyFrom = block.from + pair.key.range[0]
  const line = source.slice(0, keyFrom).split('\n').length
  const valueEnd = pair.value && 'range' in pair.value ? pair.value.range?.[1] : undefined
  const range = {
    from: keyFrom,
    to: valueEnd === undefined ? keyFrom : block.from + valueEnd,
  }
  const values = isSeq(pair.value) ? pair.value.items : [pair.value]
  const pieces: DeckCssPiece[] = []
  for (const value of values) {
    const read = piece(value as YamlNode | null, body, block.from)
    if (!read) return { ...themeScope, pieces: [], line, range, invalid: true }
    pieces.push(read)
  }
  if (!pieces.length) return { ...themeScope, pieces: [], line, range, invalid: true }
  return { ...themeScope, pieces, line, range }
}

/** The style sheets the deck's `css:` names by path, each once, in written order. */
export const deckCssFiles = (source: string): string[] => [
  ...new Set(
    readDeckCss(source).pieces.flatMap((piece) => (piece.kind === 'file' ? [piece.path] : [])),
  ),
]

/** The deck's CSS written in the deck, joined in order; files are left to who can read them. */
export const inlineDeckCss = (css: DeckCss): string =>
  css.pieces.flatMap((piece) => (piece.kind === 'inline' ? [piece.css] : [])).join('\n')

/**
 * The deck's whole style sheet: each piece in written order, a file's text from `files`. A path
 * that `files` does not hold contributes nothing and is returned in `missing`.
 */
export function deckCssText(
  css: DeckCss,
  files?: ReadonlyMap<string, string>,
): { css: string; missing: DeckCssFile[] } {
  const missing: DeckCssFile[] = []
  const parts: string[] = []
  for (const piece of css.pieces) {
    if (piece.kind === 'inline') parts.push(piece.css)
    else {
      const text = files?.get(piece.path)
      if (text === undefined) missing.push(piece)
      else parts.push(text)
    }
  }
  return { css: parts.join('\n'), missing }
}

/**
 * Where the deck's written CSS sits in its text, for colouring: each inline piece's source spans
 * paired with the CSS offsets they hold. Pieces whose lines do not map one to one are left out.
 */
export function deckCssSpans(css: DeckCss): { css: string; at: number[] }[] {
  return css.pieces.flatMap((piece) =>
    piece.kind === 'inline' && piece.lines ? [{ css: piece.css, at: piece.lines }] : [],
  )
}

/** Where an offset in a written piece's CSS is in the deck's text, when its lines map one to one. */
export function cssSourceOffset(piece: InlineDeckCss, offset: number): number | undefined {
  if (!piece.lines) return undefined
  let line = 0
  let start = 0
  for (;;) {
    const end = piece.css.indexOf('\n', start)
    if (end < 0 || offset <= end) break
    start = end + 1
    line++
  }
  const at = piece.lines[line]
  return at === undefined ? undefined : at + offset - start
}

/** The deck's CSS with only the files it names: what is read beside the deck, not in it. */
export const cssFilesOf = (css: DeckCss): DeckCss => ({
  ...css,
  pieces: css.pieces.filter((piece) => piece.kind === 'file'),
})
