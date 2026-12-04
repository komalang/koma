import type { Underscores } from '../parser/markdown/markdown'
import { listText, takesList, writeValueList } from '../parser/value-kinds'
import { readWritten } from '../text'
import type { Attr, Child, Value } from '../tree'

/**
 * Findings about how a value is spelled, not what it is (LANG-036, LANG-037): the formatter
 * writes them away without changing what is read.
 */
const SPELLING: ReadonlySet<string> = new Set(['invalid-unquoted-scalar'])

/**
 * A value as what it reads as: a list as the text its attribute's reader takes (LANG-037),
 * so writing one as the other keeps the meaning.
 */
function readAs(key: string, value: Value): Value {
  if (value.type === 'list' && (!takesList(key) || value.problem))
    return value.problem
      ? { type: 'string', value: `list ${value.written ?? ''}` }
      : { type: 'string', value: `list ${writeValueList(value.items)}` }
  if (!takesList(key)) return value
  if (value.type === 'list' && !value.problem) {
    const text = listText(key, value.items)
    return { type: 'string', value: text ?? `list ${writeValueList(value.items)}` }
  }
  return value
}

/** Ignore source positions while comparing the parsed document and diagnostics. */
export function meaning(src: string, underscores?: Underscores): string {
  return read(src, false, underscores)
}

/**
 * The meaning of a text apart from the order its tags' attributes are written in (FMT-009): each
 * node's attributes sorted by key, keeping the written order of a key written more than once, and
 * the diagnostics compared as a set, since they follow the attributes they speak of.
 */
export function meaningApartFromOrder(src: string): string {
  return read(src, true)
}

function read(src: string, apartFromOrder: boolean, underscores?: Underscores): string {
  const { tree, findings, settings } = readWritten(src, underscores)
  const order = (written: Attr[]): Attr[] => {
    const attrs = written.map(([key, value]): Attr => [key, readAs(key, value)])
    return apartFromOrder ? attrs.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)) : attrs
  }
  const strip = (child: Child): unknown =>
    typeof child === 'string'
      ? child
      : {
          head: child.head,
          attrs: order(child.attrs),
          children: child.children.map(strip),
          // A page's memos read as their place and text, wherever they are written (LANG-048).
          ...(child.memos
            ? {
                memos: child.memos.map(({ x, y, w, h, collapsed, closed, body }) => ({
                  x,
                  y,
                  w,
                  h,
                  collapsed,
                  closed,
                  text: src.slice(body.from, body.to),
                })),
              }
            : {}),
        }
  const said = findings
    .filter(({ code }) => !SPELLING.has(code))
    .map(({ code, level, detail }) => ({ code, level, detail }))
  const key = (finding: (typeof said)[number]) => JSON.stringify(finding)
  return JSON.stringify({
    tree: strip(tree),
    settings,
    findings: apartFromOrder
      ? said.sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0))
      : said,
  })
}
