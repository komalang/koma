import { atFullTextSize, FIT_SIZE_TOKENS, overflows } from '../render/fit'
import { MATH_PARTS } from '../render/math/math-engine'
import { transparentTextColor } from '../render/text/text-overflow'

/** Only report fitting if it actually reduced at least one visible text run. */
function hasShrunkVisibleText(frame: HTMLElement): boolean {
  const walker = document.createTreeWalker(frame, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  const parents = new Set<HTMLElement>()
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement
    // Text is the nearest fitted frame's: a row made smaller holds its columns' text.
    if (!parent || !node.textContent?.trim() || parent.closest('[data-fit]') !== frame) continue
    if (parent.closest(`svg, script, style, ${MATH_PARTS.assistiveOnly}`)) continue
    const type = getComputedStyle(parent)
    if (type.visibility !== 'visible') continue
    let painted =
      !transparentTextColor(type.webkitTextFillColor || type.color) ||
      (Number.parseFloat(type.webkitTextStrokeWidth) > 0 &&
        !transparentTextColor(type.webkitTextStrokeColor))
    let visible = true
    for (let at: Element | null = parent; at; at = at.parentElement) {
      const style = getComputedStyle(at)
      if (style.display === 'none' || Number(style.opacity) === 0) {
        visible = false
        break
      }
      if (
        style.backgroundClip.split(',').some((clip) => clip.trim() === 'text') &&
        (style.backgroundImage !== 'none' || !transparentTextColor(style.backgroundColor))
      )
        painted = true
    }
    if (!visible || !painted) continue
    range.selectNodeContents(node)
    if ([...range.getClientRects()].some((rect) => rect.width > 0 && rect.height > 0))
      parents.add(parent)
  }
  const actual = [...parents].map((parent) => ({
    parent,
    size: Number.parseFloat(getComputedStyle(parent).fontSize),
  }))
  if (!actual.length) return false
  const written = frame.getAttribute('style')
  try {
    for (const name of FIT_SIZE_TOKENS) frame.style.removeProperty(name)
    frame.style.removeProperty('font-size')
    return actual.some(({ parent, size }) => {
      const original = Number.parseFloat(getComputedStyle(parent).fontSize)
      return Number.isFinite(size) && Number.isFinite(original) && size < original - 0.01
    })
  } finally {
    if (written === null) frame.removeAttribute('style')
    else frame.setAttribute('style', written)
  }
}

/** The actual fitting changes in a laid-out slide, before or during export. */
export function fittedTextIn(root: ParentNode): { element: HTMLElement; share: number }[] {
  const found: { element: HTMLElement; share: number }[] = []
  for (const element of root.querySelectorAll<HTMLElement>(
    '.slot, .koma[data-from], .koma-split, .koma-footer-group',
  )) {
    if (element.dataset.fit === undefined) continue
    const share = Number(element.dataset.fit)
    const requested = Number.parseFloat(element.style.fontSize)
    const actual = Number.parseFloat(getComputedStyle(element).fontSize)
    if (
      Number.isFinite(share) &&
      share > 0 &&
      share < 1 &&
      Number.isFinite(requested) &&
      Math.abs(requested - actual) < 0.1 &&
      hasShrunkVisibleText(element)
    )
      found.push({ element, share })
  }
  return found
}

/**
 * How much more room a box whose text was made smaller needs for its text to fit at its authored
 * size, in whole pixels of the page (CLI-008, LYT-017): wider by `widen`, or taller by `taller`;
 * with `both`, wider by `widen` and taller by `taller` together. Each is the least that fits and
 * keeps the box inside the page from where it starts; neither is given when no growth inside the
 * page fits it.
 */
export interface FullSizeRoom {
  widen?: number
  taller?: number
  both?: true
}

/**
 * The least whole number of pixels, from 1 to `room`, for which `fits` holds, or undefined when
 * even `room` does not fit. More room is taken never to fit less.
 */
export function leastGrowth(fits: (px: number) => boolean, room: number): number | undefined {
  const most = Math.floor(room)
  if (most < 1 || !fits(most)) return undefined
  // `low` is known not to fit (0 is the box as it is, which overflows); `high` fits.
  let low = 0
  let high = most
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2)
    if (fits(mid)) high = mid
    else low = mid
  }
  return high
}

/** The fix to say: one growth that fits on its own, or both together (see FullSizeRoom). */
export function fullSizeRoomOf(
  widen: number | undefined,
  taller: number | undefined,
  together: () => { widen: number; taller: number } | undefined,
): FullSizeRoom {
  if (widen !== undefined || taller !== undefined)
    return {
      ...(widen === undefined ? {} : { widen }),
      ...(taller === undefined ? {} : { taller }),
    }
  const both = together()
  return both ? { ...both, both: true } : {}
}

/** What a FullSizeRoom asks for, as `koma check --layout` says it after the fit factor. */
export function fullSizeAdvice(room: FullSizeRoom): string {
  const { widen, taller } = room
  if (room.both) return `widen by ${widen} px and make ${taller} px taller to fit at full size`
  if (widen !== undefined && taller !== undefined)
    return `widen by ${widen} px or make ${taller} px taller to fit at full size`
  if (widen !== undefined) return `widen by ${widen} px to fit at full size`
  if (taller !== undefined)
    return `make ${taller} px taller to fit at full size; widening alone cannot fit it within the page`
  return 'cannot fit at full size within the page'
}

/** Runs `test` with the box's border box pinned `by` pixels longer along `axis`. */
function grown<T>(
  box: HTMLElement,
  axis: 'width' | 'height',
  size: number,
  by: number,
  test: () => T,
) {
  const style = box.getAttribute('style')
  try {
    box.style.setProperty('box-sizing', 'border-box', 'important')
    for (const name of [axis, `min-${axis}`, `max-${axis}`])
      box.style.setProperty(name, `${size + by}px`, 'important')
    return test()
  } finally {
    if (style === null) box.removeAttribute('style')
    else box.setAttribute('style', style)
  }
}

/**
 * How much wider or taller a box whose text was made smaller must be for its text to fit at its
 * authored size, its list items as close as they go before text is made smaller (see FullSizeRoom), measured as drawn: in the page's own pixels, 1920 across a
 * 16:9 page, whatever the box is shown at.
 */
export function fullSizeRoom(box: HTMLElement): FullSizeRoom {
  const page = box.closest<HTMLElement>('.slide')
  if (!page?.offsetWidth) return {}
  return atFullTextSize(box, () => {
    const at = page.getBoundingClientRect()
    const scale = at.width / page.offsetWidth || 1
    const drawn = box.getBoundingClientRect()
    const width = drawn.width / scale
    const height = drawn.height / scale
    const right = (at.right - drawn.right) / scale
    const below = (at.bottom - drawn.bottom) / scale
    const fits = () => !overflows(box)
    const widerFits = (px: number) => grown(box, 'width', width, px, fits)
    const tallerFits = (px: number) => grown(box, 'height', height, px, fits)
    return fullSizeRoomOf(leastGrowth(widerFits, right), leastGrowth(tallerFits, below), () => {
      const widen = Math.floor(right)
      if (widen < 1) return undefined
      const taller = grown(box, 'width', width, widen, () => leastGrowth(tallerFits, below))
      return taller === undefined ? undefined : { widen, taller }
    })
  })
}
