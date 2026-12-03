/**
 * Untrusted HTML read into a tree by counting characters (IO-018, IO-020), the same in Node and
 * in the browser: no DOM, no `DOMParser`, nothing run, loaded or fetched. Scripts and styles are
 * dropped with their content, comments and declarations skipped, entities decoded, and the
 * elements HTML leaves open closed where the next one implies it. Elements nest at most
 * `HTML_DEPTH_LIMIT` deep; a file nested deeper is refused.
 */
import { ImportError } from '../ir'

const HTML_DEPTH_LIMIT = 256

export interface HtmlElement {
  readonly kind: 'element'
  readonly name: string
  readonly attrs: ReadonlyMap<string, string>
  readonly children: HtmlNode[]
}

export type HtmlNode = HtmlElement | { readonly kind: 'text'; readonly text: string }

const VOID = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'source',
  'track',
  'wbr',
])
/** Elements whose content is never read: dropped whole. */
const DROPPED = new Set([
  'script',
  'style',
  'noscript',
  'template',
  'iframe',
  'object',
  'svg',
  'math',
])
/** Elements whose content is text, not markup. */
const TEXT_ONLY = new Set(['textarea', 'title', 'xmp', 'plaintext'])
/** Elements a new paragraph-level element closes an open `<p>` for. */
const CLOSES_P = new Set([
  'p',
  'div',
  'ul',
  'ol',
  'dl',
  'pre',
  'section',
  'table',
  'blockquote',
  'aside',
  'figure',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'footer',
  'hr',
])
/** An element that closes an open one of the same group, up to the element that holds them. */
const SIBLINGS: Record<string, { closes: readonly string[]; within: readonly string[] }> = {
  li: { closes: ['li'], within: ['ul', 'ol', 'menu'] },
  dt: { closes: ['dt', 'dd'], within: ['dl'] },
  dd: { closes: ['dt', 'dd'], within: ['dl'] },
  tr: { closes: ['tr', 'td', 'th'], within: ['table', 'thead', 'tbody', 'tfoot'] },
  td: { closes: ['td', 'th'], within: ['tr', 'table'] },
  th: { closes: ['td', 'th'], within: ['tr', 'table'] },
  option: { closes: ['option'], within: ['select'] },
}

const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  copy: '©',
  reg: '®',
  trade: '™',
  hellip: '…',
  mdash: '—',
  ndash: '–',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  laquo: '«',
  raquo: '»',
  times: '×',
  divide: '÷',
  minus: '−',
  middot: '·',
  bull: '•',
  deg: '°',
  euro: '€',
  pound: '£',
  yen: '¥',
  larr: '←',
  rarr: '→',
  uarr: '↑',
  darr: '↓',
  harr: '↔',
  le: '≤',
  ge: '≥',
  ne: '≠',
  plusmn: '±',
  shy: '',
  zwj: '‍',
  zwnj: '‌',
}

/** Text with its character references read: named ones HTML authors use, and numeric ones. */
function decodeEntities(text: string): string {
  return text.replace(
    /&(?:#(\d{1,7})|#[xX]([\da-fA-F]{1,6})|([A-Za-z]{2,8}));/g,
    (whole, dec, hex, name) => {
      if (name !== undefined) return NAMED[name] ?? whole
      const code = dec !== undefined ? Number(dec) : Number.parseInt(hex, 16)
      const valid = code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
      return valid ? String.fromCodePoint(code) : '�'
    },
  )
}

const ATTRIBUTE = /\s*([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/y

/** Parses HTML into a tree under a root element named `#document`. */
export function parseHtml(source: string): HtmlElement {
  const root: HtmlElement = { kind: 'element', name: '#document', attrs: new Map(), children: [] }
  const stack: HtmlElement[] = [root]
  const top = () => stack[stack.length - 1] ?? root
  const closeTo = (index: number) => {
    stack.length = Math.max(1, index)
  }
  const lastOpen = (names: readonly string[], within: readonly string[] = []) => {
    for (let index = stack.length - 1; index > 0; index--) {
      const name = stack[index]?.name ?? ''
      if (names.includes(name)) return index
      if (within.includes(name)) return -1
    }
    return -1
  }
  const text = (value: string) => {
    if (value) top().children.push({ kind: 'text', text: decodeEntities(value) })
  }
  let at = 0
  while (at < source.length) {
    const open = source.indexOf('<', at)
    if (open < 0) {
      text(source.slice(at))
      break
    }
    text(source.slice(at, open))
    if (source.startsWith('<!--', open)) {
      const close = source.indexOf('-->', open + 4)
      at = close < 0 ? source.length : close + 3
      continue
    }
    if (source[open + 1] === '!' || source[open + 1] === '?') {
      const close = source.indexOf('>', open)
      at = close < 0 ? source.length : close + 1
      continue
    }
    const tag = /^<(\/?)([A-Za-z][A-Za-z\d:-]*)/.exec(source.slice(open, open + 66))
    if (!tag) {
      text('<')
      at = open + 1
      continue
    }
    const name = (tag[2] ?? '').toLowerCase()
    at = open + tag[0].length
    const attrs = new Map<string, string>()
    ATTRIBUTE.lastIndex = at
    for (let match = ATTRIBUTE.exec(source); match; match = ATTRIBUTE.exec(source)) {
      const key = (match[1] ?? '').toLowerCase()
      if (!attrs.has(key)) attrs.set(key, decodeEntities(match[2] ?? match[3] ?? match[4] ?? ''))
      at = ATTRIBUTE.lastIndex
    }
    const end = source.indexOf('>', at)
    at = end < 0 ? source.length : end + 1
    if (tag[1]) {
      const index = lastOpen([name])
      if (index > 0) closeTo(index)
      continue
    }
    if (DROPPED.has(name) || TEXT_ONLY.has(name)) {
      const closing = new RegExp(`</${name}`, 'gi')
      closing.lastIndex = at
      const close = closing.exec(source)?.index ?? -1
      const body = source.slice(at, close < 0 ? source.length : close)
      const end = close < 0 ? -1 : source.indexOf('>', close)
      at = end < 0 ? source.length : end + 1
      const children: HtmlNode[] = TEXT_ONLY.has(name)
        ? [{ kind: 'text', text: decodeEntities(body) }]
        : []
      top().children.push({ kind: 'element', name, attrs, children })
      continue
    }
    if (CLOSES_P.has(name)) {
      const index = lastOpen(['p'], ['li', 'td', 'th', 'blockquote', 'section', 'div'])
      if (index > 0) closeTo(index)
    }
    const siblings = SIBLINGS[name]
    if (siblings) {
      const index = lastOpen(siblings.closes, siblings.within)
      if (index > 0) closeTo(index)
    }
    const element: HtmlElement = { kind: 'element', name, attrs, children: [] }
    top().children.push(element)
    if (VOID.has(name) || source[at - 2] === '/') continue
    if (stack.length > HTML_DEPTH_LIMIT)
      throw new ImportError('unreadable', `the file nests deeper than ${HTML_DEPTH_LIMIT} elements`)
    stack.push(element)
  }
  return root
}

/** The element's classes. */
export const classes = (element: HtmlElement): string[] =>
  (element.attrs.get('class') ?? '').split(/\s+/).filter(Boolean)

/** The first element under `from`, in document order, that `test` takes. */
export function find(
  from: HtmlElement,
  test: (element: HtmlElement) => boolean,
): HtmlElement | undefined {
  for (const child of from.children) {
    if (child.kind !== 'element') continue
    if (test(child)) return child
    const found = find(child, test)
    if (found) return found
  }
  return undefined
}

/** The text an element holds, as written. */
export function textContent(node: HtmlNode): string {
  return node.kind === 'text' ? node.text : node.children.map(textContent).join('')
}
