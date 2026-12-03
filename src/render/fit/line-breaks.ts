import { type Roots, within } from './roots'

/**
 * The width, in characters of its own size, below which Japanese text breaks anywhere rather
 * than between phrases (THM-001). From 8 up a phrase break may leave a short line or take one
 * more line, which reads better than a word split at the line end.
 */
const PHRASE_MIN_CHARACTERS = 8

/**
 * Marks each slot, placed element and caption under `root` that is too narrow for phrase
 * breaks (`data-short-lines`), so its Japanese text breaks anywhere instead (THM-001).
 */
export function markShortLines(root: Roots) {
  const blocks = within(root, '.slide:lang(ja) :is(.slot, .koma, figcaption)')
  // Every block is measured before any is marked, so the page is laid out once rather than once
  // a block (SRC-004). A mark changes how its block's text breaks, which may change how wide
  // another block is drawn, so the blocks are measured again until no mark changes.
  for (let pass = 0; pass < 4; pass++) {
    const short = blocks.map((block) => {
      const style = getComputedStyle(block)
      const inner =
        block.clientWidth -
        Number.parseFloat(style.paddingLeft || '0') -
        Number.parseFloat(style.paddingRight || '0')
      return inner > 0 && inner < PHRASE_MIN_CHARACTERS * Number.parseFloat(style.fontSize)
    })
    let changed = false
    blocks.forEach((block, i) => {
      if (short[i] === block.hasAttribute('data-short-lines')) return
      block.toggleAttribute('data-short-lines', short[i])
      changed = true
    })
    if (!changed) return
  }
}

/** The fewest characters a paragraph's last line is left with, when it has more lines (THM-001). */
const LAST_LINE_MIN_CHARACTERS = 3

/**
 * The characters on the last line of `block`, counted from its end and up to `limit + 1`, or
 * undefined when it has one line. Spaces are not counted.
 */
function lastLineLength(block: HTMLElement, limit: number): number | undefined {
  const walker = block.ownerDocument.createTreeWalker(block, NodeFilter.SHOW_TEXT)
  const texts: Text[] = []
  for (let node = walker.nextNode(); node; node = walker.nextNode()) texts.push(node as Text)
  const range = block.ownerDocument.createRange()
  // Where nothing is laid out, as in a test's document, nothing is measured.
  if (!range.getClientRects) return undefined
  let line: DOMRect | undefined
  let count = 0
  for (let t = texts.length - 1; t >= 0; t--) {
    const text = texts[t] as Text
    for (let end = text.data.length; end > 0; ) {
      const low = text.data.charCodeAt(end - 1)
      const start = low >= 0xdc00 && low <= 0xdfff && end > 1 ? end - 2 : end - 1
      const character = text.data.slice(start, end)
      end = start
      if (/^\s$/u.test(character) || character === '\u2060') continue
      range.setStart(text, start)
      range.setEnd(text, start + character.length)
      const rect = range.getClientRects()[0]
      if (!rect || rect.width === 0) continue
      if (!line) line = rect
      // A character that ends above the middle of the last line is on the line before.
      else if (rect.bottom <= line.top + line.height / 2) return count
      if (++count > limit) return count
    }
  }
  return undefined
}

/**
 * A paragraph whose last line would hold one or two characters is drawn up to 3 em narrower,
 * a little at a time, so more of its words go to the last line; the narrowing is kept only
 * when it takes no more lines (THM-001). Chrome's `text-wrap: pretty` does this only for
 * short paragraphs.
 */
export function lengthenLastLines(root: ParentNode) {
  for (const block of root.querySelectorAll<HTMLElement>(
    '.slide:lang(ja) :is(.slot, .koma) :is(p, li)',
  )) {
    if (block.hasAttribute('data-narrowed')) {
      block.style.removeProperty('padding-inline')
      block.removeAttribute('data-narrowed')
    }
    const short = lastLineLength(block, LAST_LINE_MIN_CHARACTERS - 1)
    if (short === undefined || short >= LAST_LINE_MIN_CHARACTERS) continue
    const style = getComputedStyle(block)
    if (style.paddingLeft !== '0px' || style.paddingRight !== '0px') continue
    const em = Number.parseFloat(style.fontSize)
    const height = block.getBoundingClientRect().height
    const centred = style.textAlign === 'center'
    let kept = false
    for (const step of [1, 2, 3]) {
      const narrower = step * em
      block.style.setProperty('padding-inline', centred ? `${narrower / 2}px` : `0 ${narrower}px`)
      const now = lastLineLength(block, LAST_LINE_MIN_CHARACTERS - 1)
      if (
        block.getBoundingClientRect().height <= height + 0.5 &&
        now !== undefined &&
        now >= LAST_LINE_MIN_CHARACTERS
      ) {
        kept = true
        break
      }
    }
    if (kept) block.setAttribute('data-narrowed', '')
    else block.style.removeProperty('padding-inline')
  }
}
