/**
 * Whether the slot's text runs out of it: below, as a long list does, or out of the slide,
 * as text growing upward from a cover's middle line does.
 * Also what `koma check --layout` reports, once the text is as small as it goes (CLI-008).
 */
export function overflows(slot: HTMLElement) {
  // Empty authored slots may draw a placeholder; it is not authored overflowing text.
  if (!slot.textContent?.trim() && !slot.querySelector('img, svg, canvas, video, iframe'))
    return false
  // Width-fitted figures and auto-height free boxes size to content; subscript/glyph overhang is checked below (LYT-017).
  const sizedByContent =
    (slot.dataset.figureFit === 'width' && !slot.style.height) ||
    (slot.matches(
      ':is(.box.koma[data-tag="box"]:not([data-slot]), .koma[data-tag="box"][data-free]):not([data-fixed-box-height])',
    ) &&
      !slot.style.height &&
      !slot.style.blockSize &&
      getComputedStyle(slot).maxHeight === 'none')
  const box = slot.getBoundingClientRect()
  const page = slot.closest<HTMLElement>('.slide')
  const pageScale = page?.offsetWidth ? page.getBoundingClientRect().width / page.offsetWidth : 1
  // DOM rectangles are screen-scaled; the existing one-pixel tolerance is in page coordinates,
  // just like clientHeight above. Canvas and presentation must fit the same authored text.
  const tolerance = Number.isFinite(pageScale) && pageScale > 0 ? pageScale : 1
  const checksScroll = !sizedByContent && slot.scrollHeight > slot.clientHeight + 1
  if (checksScroll && !headingLinesFit(slot) && !captionLinesFit(slot, box, tolerance)) return true
  // A slot that grows with its text, as on a cover or a section, runs out of its layout.
  const layout = laidOutIn(slot)?.getBoundingClientRect()
  if (layout && (box.top < layout.top - tolerance || box.bottom > layout.bottom + tolerance))
    return true
  return [...slot.children].some((child) => {
    if (child.matches('.value')) return false
    // A run of text is measured by its lines, which scrollHeight has: its glyphs' box is as tall
    // as the face makes it and may reach past a line that fits.
    if (getComputedStyle(child).display === 'inline') return false
    const drawn = child.getBoundingClientRect()
    // Something not drawn, as an empty title, has no place to run out of the slot from.
    if (drawn.width === 0 && drawn.height === 0) return false
    return drawn.top < box.top - tolerance || drawn.bottom > box.bottom + tolerance
  })
}

/** How many lines a block's text is drawn on, counted from its fragments, not its height. */
function drawnLines(block: Element) {
  const range = block.ownerDocument.createRange()
  range.selectNodeContents(block)
  if (!range.getClientRects) return 0
  return new Set(
    [...range.getClientRects()].filter((rect) => rect.width && rect.height).map((rect) => rect.top),
  ).size
}

/**
 * A figure fitted into its area keeps its caption under the picture inside that area. What
 * scrollHeight adds past the area is then the caption's glyphs reaching past their line, as a
 * CJK face's do, when the picture's area does not run over, each caption block's lines fit its
 * own height, and the caption ends inside the figure. A caption that runs out still overflows.
 */
function captionLinesFit(slot: HTMLElement, box: DOMRect, tolerance: number) {
  if (slot.dataset.figureFit !== 'contain') return false
  const figure = slot.querySelector(':scope > .koma-figure')
  const media = figure?.querySelector<HTMLElement>(':scope > .koma-figure-media')
  const caption = figure?.querySelector<HTMLElement>(':scope > figcaption')
  if (!media || !caption) return false
  if (media.scrollHeight > media.clientHeight + 1) return false
  if (caption.getBoundingClientRect().bottom > box.bottom + tolerance) return false
  const blocks = caption.children.length ? [...caption.children] : [caption]
  return blocks.every((block) => {
    if (!(block instanceof HTMLElement)) return false
    const lineHeight = Number.parseFloat(getComputedStyle(block).lineHeight)
    if (!Number.isFinite(lineHeight)) return false
    const lines = drawnLines(block)
    return lines > 0 && lines * lineHeight <= block.clientHeight + 1
  })
}

/** A renderer heading's line boxes, unlike font ink, determine its text flow height.
 * Limit this exception to one plain heading: mixed/inline/media content keeps the
 * existing scroll test. Count actual wrapped lines, never infer them from height. */
function headingLinesFit(slot: HTMLElement) {
  const heading = slot.firstElementChild
  if (
    !heading?.matches('h1,h2,h3,h4,h5,h6') ||
    [...slot.childNodes].some(
      (node) => node !== heading && (node.nodeType !== 3 || node.textContent?.trim()),
    )
  )
    return false
  const drawn = heading.getBoundingClientRect()
  if (!drawn.width || !drawn.height) return false
  const style = getComputedStyle(heading)
  if (Number.parseFloat(style.paddingTop) > 0 || Number.parseFloat(style.paddingBottom) > 0)
    return false
  // The renderer keeps one plain paragraph's source range in an otherwise unstyled span.
  const words = heading.children.length === 1 ? heading.firstElementChild : heading
  if (
    !words ||
    (words !== heading && !words.matches('span[data-from][data-to]')) ||
    words.children.length
  )
    return false
  if (
    words !== heading &&
    [...heading.childNodes].some(
      (node) => node !== words && (node.nodeType !== 3 || node.textContent?.trim()),
    )
  )
    return false
  const wordsStyle = getComputedStyle(words)
  if (wordsStyle.display !== 'inline' && words !== heading) return false
  if (
    ['fontSize', 'fontFamily', 'fontWeight', 'lineHeight'].some(
      (key) =>
        wordsStyle[key as keyof CSSStyleDeclaration] !== style[key as keyof CSSStyleDeclaration],
    )
  )
    return false
  const lineHeight = Number.parseFloat(style.lineHeight)
  if (!Number.isFinite(lineHeight)) return false
  const range = slot.ownerDocument.createRange()
  range.selectNodeContents(words)
  if (!range.getClientRects) return false
  // One line may have several fragments, including a trailing space at a wrap or bidi runs.
  // The plain, uniformly styled heading above lets fragments at the same top share a line.
  const lines = new Set(
    [...range.getClientRects()].filter((rect) => rect.width && rect.height).map((rect) => rect.top),
  ).size
  return lines > 0 && lines * lineHeight <= heading.clientHeight + 1
}

/**
 * What a slot is laid out in: its nearest ancestor with a box of its own. A group that only
 * gathers komas for their meaning, as a page's heading, has none (LANG-017).
 */
function laidOutIn(slot: HTMLElement): HTMLElement | null {
  let parent = slot.parentElement
  // The page's bands are not what a frame is laid out in: the page is (THM-023).
  while (
    parent &&
    (getComputedStyle(parent).display === 'contents' || parent.hasAttribute('data-band'))
  )
    parent = parent.parentElement
  return parent
}
