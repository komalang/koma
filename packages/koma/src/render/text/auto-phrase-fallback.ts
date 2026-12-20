/**
 * Phrase breaks for Japanese where the browser has no `word-break: auto-phrase` (THM-001), as
 * in the macOS app's WebKit view: the drawn text gets a `<wbr>` at each phrase (文節) boundary
 * BudouX finds, the model Chromium's own `auto-phrase` is built on, and the elements holding it
 * are marked `data-auto-phrase-fallback`, which `slide-boxes-figures.css` keeps from breaking
 * anywhere else. Only the drawing changes: the source, its tidying and an editor's text never do.
 *
 * Where the browser breaks phrases itself, nothing is loaded and nothing is walked. BudouX is
 * fetched on first need; once it is in, the pages that asked are fitted again (`refit`), so the
 * text's size and overflow follow the new lines. Remove this module, its call in `fitSlots` and
 * its rule in `slide-boxes-figures.css` once every browser Koma draws in breaks phrases.
 */

/** What a fallback page holds: a Japanese slide. */
const PAGES = '.slide:lang(ja)'

/** Text that keeps its own breaks: math, code, drawings, editors and what joins with math. */
const EXCLUDED =
  '.katex, math, mjx-container, [data-math-tex], code, pre, kbd, samp, svg, script, style, textarea, [contenteditable]:not([contenteditable="false"]), .cm-editor, .box-editor, [data-in-slot-editor], .koma-math-run'

/** The mark on an element whose text has had its phrase breaks drawn. */
export const FALLBACK_MARK = 'data-auto-phrase-fallback'

/** Kana, kanji and the CJK marks: a boundary is drawn only beside one of these. */
const JAPANESE = /[\p{scx=Hiragana}\p{scx=Katakana}\p{scx=Han}　-〿＀-￯]/u

/** Characters a line must not start with (行頭禁則) or that join with what precedes them. */
const NO_BREAK_BEFORE =
  /^[、。，．,.・：；:;！？!?)）」』】〕〉》｝］\]}ー〜…‥ぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶ々%％ ⁠]/u

/** Characters a line must not end with (行末禁則) or that join with what follows them. */
const NO_BREAK_AFTER = /[(（「『【〔〈《｛［[{ ⁠]$/u

/**
 * A middle dot (中点) joining two Japanese words, as in 大離調・強駆動: a line may end after it
 * (never start with it, as `NO_BREAK_BEFORE` keeps), which BudouX often misses, splitting the
 * word after it instead. Letters and digits on either side (A・B, 1・2) are left as they are.
 */
const MIDDLE_DOT =
  /(?<=[\p{scx=Hiragana}\p{scx=Katakana}\p{scx=Han}])・(?=[\p{scx=Hiragana}\p{scx=Katakana}\p{scx=Han}])/gu

/** A URL written in the text, which is never broken inside. */
const URL = /(?:[a-z][a-z\d+.-]*:\/\/|www\.)[^\s　-〿＀-￯]*/giu

type Segment = (text: string) => string[]

let segment: Segment | undefined
let loading: Promise<Segment | undefined> | undefined
/** The roots that asked while BudouX was on its way, fitted again once it is in. */
const waiting = new Set<ParentNode>()
/** Text nodes already broken (or found to need nothing), so a page is never broken twice. */
const done = new WeakSet<Text>()

/**
 * Whether `text` was broken before, in this page or in the page it was copied from: broken text
 * sits beside a `<wbr>` in an element that carries the mark.
 */
function broken(text: Text, parent: Element): boolean {
  if (done.has(text)) return true
  if (!parent.hasAttribute(FALLBACK_MARK)) return false
  return text.previousSibling?.nodeName === 'WBR' || text.nextSibling?.nodeName === 'WBR'
}

/** Whether the browser breaks Japanese phrases itself. Without CSS to ask (as in a test's DOM), it is taken to. */
function breaksPhrasesNatively(): boolean {
  if (typeof CSS === 'undefined' || typeof CSS.supports !== 'function') return true
  return CSS.supports('word-break', 'auto-phrase')
}

/** Loads BudouX's Japanese model once; undefined when it cannot be had. */
function load(): Promise<Segment | undefined> {
  loading ??= import('budoux').then(
    ({ Parser, jaModel }) => {
      const parser = new Parser(jaModel)
      segment = (text) => parser.parse(text)
      return segment
    },
    () => undefined,
  )
  return loading
}

/** The Japanese pages under (or at) each root. */
function pagesOf(roots: readonly ParentNode[]): Element[] {
  return roots.flatMap((root) => {
    const inner = [...root.querySelectorAll(PAGES)]
    return root instanceof Element && root.matches(PAGES) ? [root, ...inner] : inner
  })
}

/** Whether `root` is connected and not hidden with `display: none`, where measuring gives 0×0. */
function isLaidOut(root: ParentNode): boolean {
  if (!(root as Node).isConnected) return false
  if (root instanceof Element && typeof getComputedStyle === 'function')
    return getComputedStyle(root).display !== 'none'
  return true
}

/**
 * Loads BudouX and draws phrase breaks in the Japanese pages under `roots` before a one-shot
 * export or measurement runs `fitSlots`, so no late async refit can run after a print host hides
 * itself (EXP-001, THM-001, THM-024).
 */
export async function requirePhraseBreaks(
  roots: ParentNode | readonly ParentNode[],
): Promise<void> {
  if (breaksPhrasesNatively()) return
  const list = Array.isArray(roots) ? roots : [roots]
  const pages = pagesOf(list)
  if (pages.length === 0) return
  const ready = segment ?? (await load())
  if (!ready) return
  for (const page of pages) breakPage(page, ready)
}

/**
 * Draws phrase breaks in the Japanese pages under `roots` where the browser does not, and asks
 * for `refit` of the roots still on the page once BudouX first arrives.
 */
export function drawPhraseBreaks(
  roots: readonly ParentNode[],
  refit: (roots: readonly ParentNode[]) => void,
): void {
  if (breaksPhrasesNatively()) return
  const pages = pagesOf(roots)
  if (pages.length === 0) return
  if (segment) {
    for (const page of pages) breakPage(page, segment)
    return
  }
  for (const root of roots) waiting.add(root)
  void load().then((ready) => {
    const due = [...waiting].filter(isLaidOut)
    waiting.clear()
    if (ready && due.length > 0) refit(due)
  })
}

/** Breaks every text node of `page` that has Japanese and is not excluded. */
function breakPage(page: Element, segmentOf: Segment): void {
  const doc = page.ownerDocument
  const walker = doc.createTreeWalker(page, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const text = node as Text
      const parent = text.parentElement
      if (!parent || !JAPANESE.test(text.data) || broken(text, parent))
        return NodeFilter.FILTER_REJECT
      if (parent.closest(EXCLUDED) || !parent.matches(':lang(ja)')) return NodeFilter.FILTER_REJECT
      return NodeFilter.FILTER_ACCEPT
    },
  })
  const texts: Text[] = []
  for (let node = walker.nextNode(); node; node = walker.nextNode()) texts.push(node as Text)
  for (const text of texts) breakText(text, segmentOf)
}

/** The offsets in `text` where a phrase break is drawn. */
export function breaksIn(text: string, segmentOf: Segment): number[] {
  const urls = [...text.matchAll(URL)].map((match) => [match.index, match.index + match[0].length])
  const dots = new Set([...text.matchAll(MIDDLE_DOT)].map((match) => match.index + 1))
  const candidates = new Set(dots)
  let end = 0
  for (const phrase of segmentOf(text).slice(0, -1)) {
    end += phrase.length
    // A single character cut off after a middle dot (大離調・強|駆動) stays with its word.
    if (!dots.has(end - 1)) candidates.add(end)
  }
  const offsets: number[] = []
  for (const at of [...candidates].sort((a, b) => a - b)) {
    if (at <= 0 || at >= text.length) continue
    const before = text.slice(0, at)
    const after = text.slice(at)
    if (!JAPANESE.test(before.slice(-1)) && !JAPANESE.test(after.slice(0, 1))) continue
    if (/\s$/u.test(before) || /^\s/u.test(after)) continue
    if (NO_BREAK_AFTER.test(before) || NO_BREAK_BEFORE.test(after)) continue
    if (urls.some(([from = 0, to = 0]) => at > from && at < to)) continue
    offsets.push(at)
  }
  return offsets
}

function breakText(text: Text, segmentOf: Segment) {
  const parent = text.parentElement
  if (!parent) return
  const offsets = breaksIn(text.data, segmentOf)
  parent.setAttribute(FALLBACK_MARK, '')
  done.add(text)
  // From the end, so each split leaves the offsets before it where they were.
  for (const offset of offsets.reverse()) {
    const rest = text.splitText(offset)
    done.add(rest)
    rest.before(text.ownerDocument.createElement('wbr'))
  }
}
