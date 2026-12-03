import { type GlyphLines, glyphMetricsOf, glyphShift, lineKindOf } from './glyph-metrics'

/**
 * The frames whose height is set apart from what they hold (RND-016): a layout's slot, a box
 * whose file writes its height, and a region of a split that shares its parent's height.
 */
export const GLYPH_FRAMES =
  '.slide .slot, .slide .box.koma[data-fixed-box-height]:not(.line), .slide .koma-split[data-fill] > .koma[data-from]'

/** The blocks of text a frame of text alone holds. */
const TEXT_BLOCK = 'p, h1, h2, h3, h4, h5, h6'

/** What makes a frame hold more than text: elements, pictures, maths, tables, lists, rules. */
const NOT_TEXT =
  '.koma, .koma-split, img, svg, picture, video, canvas, iframe, .math-render, .math-display, table, figure, hr, ul, ol, dl, pre, blockquote'

/** The mark a frame set by its glyphs carries, in slide pixels, and the variable it moves by. */
const GLYPH_SHIFT = 'glyphShift'
export const GLYPH_SHIFT_VARIABLE = '--koma-glyph-shift'

/** The text blocks of a fixed-height frame that centres text alone, or undefined. */
function textBlocksOf(frame: HTMLElement, style: CSSStyleDeclaration): HTMLElement[] | undefined {
  if (frame.clientHeight === 0 || !/\bcenter\b/u.test(style.alignContent)) return undefined
  // A slot set to its content's height, as a cover's title is, is not a fixed height.
  if (frame.matches('.slot') && !['normal', 'stretch', 'auto'].includes(style.alignSelf))
    return undefined
  const blocks = [...frame.children]
  if (
    blocks.length === 0 ||
    !blocks.every((block): block is HTMLElement => block.matches(TEXT_BLOCK)) ||
    frame.querySelector(NOT_TEXT) ||
    !frame.textContent?.trim()
  )
    return undefined
  return blocks
}

/**
 * How far below `frame`'s padding edge `element`'s top is drawn, in the frame's own pixels:
 * measured from their drawn rectangles, which are not rounded to whole pixels as offsets are,
 * and scaled back by the frame's drawn width against its laid-out width, as a page drawn smaller
 * on the canvas is. The frame must not be turned while it is measured.
 */
function topWithin(element: HTMLElement, frame: HTMLElement): number | undefined {
  const drawn = frame.getBoundingClientRect()
  if (frame.offsetWidth === 0 || drawn.width === 0) return undefined
  const scale = drawn.width / frame.offsetWidth
  return (element.getBoundingClientRect().top - drawn.top) / scale - frame.clientTop
}

/** The text of a block's first and of its last line, as laid out. */
function edgeLines(block: HTMLElement): { first: string; last: string } {
  const range = block.ownerDocument.createRange()
  const characters: { text: string; middle: number; top: number; bottom: number }[] = []
  const walker = block.ownerDocument.createTreeWalker(block, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const value = node.nodeValue ?? ''
    let index = 0
    for (const text of value) {
      if (text.trim()) {
        range.setStart(node, index)
        range.setEnd(node, index + text.length)
        const rect = range.getBoundingClientRect()
        if (rect.height > 0)
          characters.push({
            text,
            middle: rect.top + rect.height / 2,
            top: rect.top,
            bottom: rect.bottom,
          })
      }
      index += text.length
    }
  }
  const head = characters[0]
  const tail = characters.at(-1)
  const on = (line: { top: number; bottom: number } | undefined) =>
    characters
      .filter((one) => line && one.middle >= line.top && one.middle <= line.bottom)
      .map((one) => one.text)
      .join('')
  return { first: on(head), last: on(tail) }
}

/** A mark laid on a baseline, which measures where the baseline is without drawing anything. */
function probe(document: Document): HTMLElement {
  const mark = document.createElement('span')
  mark.setAttribute('aria-hidden', 'true')
  mark.style.cssText =
    'display:inline-block;width:0;height:0;margin:0;padding:0;border:0;vertical-align:baseline'
  return mark
}

/**
 * Sets the text of each fixed-height frame under `roots` that centres text alone by its glyphs
 * (RND-016): the middle between its first line's top and its last line's bottom goes to the
 * middle of its content box. A line with a Latin letter or a digit stands from its cap height to
 * its baseline; a line of ideographs and kana alone fills its ideographic em box. The figures are
 * the face's own (glyph-metrics.ts), never the ink of the characters typed. The frame is marked
 * with the shift in slide pixels, which moves its blocks without laying them out again, so the
 * canvas, the PDF, the picture and the HTML file all draw it where it is measured here.
 */
export function centreGlyphs(roots: readonly ParentNode[]) {
  const frames = roots.flatMap((root) => [...root.querySelectorAll<HTMLElement>(GLYPH_FRAMES)])
  // Read every frame's style first, then lay every probe, then measure: one layout for all.
  const found = frames.flatMap((frame) => {
    const style = getComputedStyle(frame)
    const blocks = textBlocksOf(frame, style)
    const first = blocks?.[0]
    const last = blocks?.at(-1)
    if (!first || !last) {
      clear(frame)
      return []
    }
    return [{ frame, style, first, last, blockStyle: getComputedStyle(first) }]
  })
  const measured = found.map((one) => {
    const { frame } = one
    // Measured where it is laid out: not yet moved, and not turned.
    // The style is put back as written, not as the browser would write it again.
    const written = frame.getAttribute('style')
    if (one.style.transform !== 'none') frame.style.transform = 'none'
    if (frame.style.getPropertyValue(GLYPH_SHIFT_VARIABLE))
      frame.style.setProperty(GLYPH_SHIFT_VARIABLE, '0px')
    const head = probe(frame.ownerDocument)
    const tail = probe(frame.ownerDocument)
    one.first.prepend(head)
    one.last.append(tail)
    return { ...one, head, tail, written }
  })
  const shifts = measured.map(({ frame, style, first, last, blockStyle, head, tail }) => {
    const firstBaseline = topWithin(head, frame)
    const lastBaseline = topWithin(tail, frame)
    if (firstBaseline === undefined || lastBaseline === undefined) return undefined
    const lines: GlyphLines = {
      firstBaseline,
      lastBaseline,
      fontSize: Number.parseFloat(blockStyle.fontSize),
      first: lineKindOf(edgeLines(first).first),
      last: lineKindOf(edgeLines(last).last),
      metrics: glyphMetricsOf(blockStyle.fontFamily),
    }
    const top = Number.parseFloat(style.paddingTop) || 0
    const bottom = Number.parseFloat(style.paddingBottom) || 0
    return glyphShift(lines, top, frame.clientHeight - top - bottom)
  })
  for (const { frame, head, tail, written } of measured) {
    head.remove()
    tail.remove()
    if (frame.getAttribute('style') !== written) {
      if (written === null) frame.removeAttribute('style')
      else frame.setAttribute('style', written)
    }
  }
  measured.forEach(({ frame }, index) => {
    const shift = shifts[index]
    if (shift === undefined || !Number.isFinite(shift)) clear(frame)
    else setGlyphShift(frame, Math.round(shift * 100) / 100)
  })
}

/** Marks `frame` drawn with its blocks `shift` slide pixels down (RND-016). */
export function setGlyphShift(frame: HTMLElement, shift: number) {
  const value = String(shift)
  if (frame.dataset[GLYPH_SHIFT] === value) return
  frame.dataset[GLYPH_SHIFT] = value
  writeShift(frame, `${GLYPH_SHIFT_VARIABLE}:${shift}px`)
}

/**
 * The frame's written style with the shift's declaration in place of any before, added to the
 * text as written: the browser would write the whole style again its own way, and the HTML file
 * keeps a box's style as the page wrote it.
 */
function writeShift(frame: HTMLElement, declaration: string) {
  const kept = (frame.getAttribute('style') ?? '')
    .replace(new RegExp(`;?\\s*${GLYPH_SHIFT_VARIABLE}\\s*:[^;]*`, 'g'), '')
    .trim()
  const style = [kept, declaration].filter(Boolean).join(kept.endsWith(';') ? '' : ';')
  if (style) frame.setAttribute('style', style)
  else frame.removeAttribute('style')
}

function clear(frame: HTMLElement) {
  if (frame.dataset[GLYPH_SHIFT] === undefined) return
  delete frame.dataset[GLYPH_SHIFT]
  writeShift(frame, '')
}

/** The shift a frame is drawn with (RND-016), in slide pixels, if it is set by its glyphs. */
export function glyphShiftOf(frame: HTMLElement): number | undefined {
  const value = frame.dataset[GLYPH_SHIFT]
  if (value === undefined) return undefined
  const shift = Number(value)
  return Number.isFinite(shift) ? shift : undefined
}
