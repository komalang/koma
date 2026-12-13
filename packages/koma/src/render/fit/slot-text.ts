import { fitTablesIn } from '../table-columns'
import { hasTightenableGaps } from '../text/text-gaps'
import { alignOf } from './aligned-frames'
import { ONE_LINE_REFERENCES_MIN, onOneLine, prefersOneLine } from './one-line-references'
import { overflows } from './overflow'

/** The size tokens a slot's text is set in; each is scaled by the same amount. */
export const FIT_SIZE_TOKENS = [
  '--koma-font-size',
  '--koma-h1-size',
  '--koma-h2-size',
  '--koma-subheading-size',
  '--koma-subheading-2-size',
  '--koma-lead-size',
  '--koma-code-size',
  '--koma-caption-size',
  '--koma-footnote-size',
]

/** The slots whose text is never made smaller (LYT-017, LANG-010). */
const KEEPS_SIZE = new Set(['subtitle', 'label'])

/**
 * How far a slot's list gap is taken from the wide value (1) towards the tight one (0), read by
 * the items' `--list-item-gap` in slide.css.
 */
const LIST_GAP_SHARE = '--list-gap-share'

/** Default block padding measured for a fixed-height, centred box (LYT-017). */
export const FIT_BLOCK_PADDING = '--koma-fit-pad-block'

/** The smallest share of its size a slot's text is made. */
const SMALLEST = 0.5

/** How many halvings the search for the largest size that fits takes. */
const STEPS = 7

type Declaration = { value: string; priority: string }
/** The marks fitting leaves: `data-fit` when the text is made smaller to fit, `data-fit-gap` when
 * its list gap is taken down, `data-fit-line` when a slide's footnotes that fit are made smaller
 * only to stand on one line (THM-024), which is not reported as `text-shrunk`. */
type Mark = 'fit' | 'fitGap' | 'fitLine'
const MARKS: Mark[] = ['fit', 'fitGap', 'fitLine']
type FitStyle = {
  original: Map<string, Declaration>
  applied: Map<string, Declaration>
  marks: Partial<Record<Mark, string>>
}
const fitting = new WeakMap<HTMLElement, FitStyle>()

function declaration(slot: HTMLElement, name: string): Declaration {
  return {
    value: slot.style.getPropertyValue(name),
    priority: slot.style.getPropertyPriority(name),
  }
}

/** Restore only our own transient declarations. Redraw removes the marker and replaces
 * attributes, so a reused editor node's newly authored style is never restored over. */
export function restore(slot: HTMLElement) {
  const previous = fitting.get(slot)
  fitting.delete(slot)
  if (!previous) return
  const marks = Object.entries(previous.marks) as [Mark, string][]
  if (marks.some(([name, mark]) => slot.dataset[name] !== mark)) return
  for (const [name, applied] of previous.applied) {
    const current = declaration(slot, name)
    if (current.value !== applied.value || current.priority !== applied.priority) continue
    const original = previous.original.get(name)
    if (original?.value) slot.style.setProperty(name, original.value, original.priority)
    else slot.style.removeProperty(name)
  }
  for (const name of MARKS) delete slot.dataset[name]
}

/**
 * What `measure` finds with the slot's text back at its authored size; the fitting is put back
 * as it was afterwards. Used to say how much room the text needs not to be made smaller.
 */
function atAuthoredSize<T>(slot: HTMLElement, measure: () => T): T {
  const state = fitting.get(slot)
  const style = slot.getAttribute('style')
  const marks = MARKS.map((name) => [name, slot.dataset[name]] as const)
  if (state) restore(slot)
  else {
    for (const name of FIT_SIZE_TOKENS) slot.style.removeProperty(name)
    slot.style.removeProperty('font-size')
    slot.style.removeProperty(LIST_GAP_SHARE)
  }
  try {
    return measure()
  } finally {
    if (style === null) slot.removeAttribute('style')
    else slot.setAttribute('style', style)
    for (const [name, value] of marks) if (value !== undefined) slot.dataset[name] = value
    if (state) fitting.set(slot, state)
  }
}

/**
 * What `measure` finds with the slot's text at its authored size and its list items as close as
 * fitting takes them before it makes text smaller (LYT-017): the room the text needs for
 * `text-shrunk` not to be said.
 */
export function atFullTextSize<T>(slot: HTMLElement, measure: () => T): T {
  return atAuthoredSize(slot, () => {
    if (hasTightenableGaps(slot, getComputedStyle(slot)))
      slot.style.setProperty(LIST_GAP_SHARE, '0')
    return measure()
  })
}

/** Sets `name` on the slot for fitting, keeping what was written there to put back. */
function apply(slot: HTMLElement, name: string, value: string) {
  let state = fitting.get(slot)
  if (!state) {
    state = { original: new Map(), applied: new Map(), marks: {} }
    fitting.set(slot, state)
  }
  if (!state.original.has(name)) state.original.set(name, declaration(slot, name))
  slot.style.setProperty(name, value, state.original.get(name)?.priority)
  state.applied.set(name, declaration(slot, name))
  return state
}

function mark(slot: HTMLElement, state: FitStyle, name: Mark, share: number) {
  state.marks[name] = share.toFixed(3)
  slot.dataset[name] = state.marks[name]
}

/** The sizes the slot's text is set in at its authored size: its size tokens and its own size. */
type TextSizes = { tokens: [string, number][]; fontSize: number }

function textSizes(slot: HTMLElement): TextSizes {
  const style = getComputedStyle(slot)
  const tokens = FIT_SIZE_TOKENS.flatMap((name): [string, number][] => {
    const size = Number.parseFloat(style.getPropertyValue(name))
    return Number.isFinite(size) ? [[name, size]] : []
  })
  return { tokens, fontSize: Number.parseFloat(style.fontSize) }
}

/** Sets the slot's text at `share` of its authored size. */
function scale(slot: HTMLElement, sizes: TextSizes, share: number, name: Mark = 'fit') {
  let state: FitStyle | undefined
  for (const [token, size] of [...sizes.tokens, ['font-size', sizes.fontSize]] as [
    string,
    number,
  ][])
    state = apply(slot, token, `${size * share}px`)
  if (state) mark(slot, state, name, share)
}

/** Sets the slot's list gap `share` of the way from its tight value to its wide one. */
function tighten(slot: HTMLElement, share: number) {
  mark(slot, apply(slot, LIST_GAP_SHARE, String(share)), 'fitGap', share)
}

/** The largest share in [low, high] for which `set` leaves the slot fitting (by default, not
 * overflowing), given that `low` fits and `high` does not; the slot is left set at it. */
function largestFitting(
  slot: HTMLElement,
  low: number,
  high: number,
  set: (share: number) => void,
  fits = () => !overflows(slot),
) {
  for (let step = 0; step < STEPS; step++) {
    const share = (low + high) / 2
    set(share)
    if (fits()) low = share
    else high = share
  }
  set(low)
}

/** Fit a fixed-height text box by yielding its default padding before its text size (LYT-017). */
function fitCenteredPadding(slot: HTMLElement) {
  if (!slot.matches('.box[data-fixed-box-height]:not(.shape)') || !slot.textContent?.trim()) return
  const style = getComputedStyle(slot)
  if (style.display !== 'block' || alignOf(style.alignContent) !== 'center') return
  const pad = Number.parseFloat(style.paddingTop)
  if (pad <= 0 || pad !== Number.parseFloat(style.paddingBottom)) return
  if (slot.querySelector('.koma, img, svg:not(.math-render svg), .math-display, table, figure, hr'))
    return
  const first = slot.firstElementChild
  const last = slot.lastElementChild
  if (
    !(first instanceof HTMLElement) ||
    !(last instanceof HTMLElement) ||
    first.offsetParent !== slot ||
    last.offsetParent !== slot
  )
    return
  // Offset metrics keep the measurement in slide pixels, even for a scaled or turned box.
  const top = first.offsetTop - (Number.parseFloat(getComputedStyle(first).marginTop) || 0)
  const bottom =
    last.offsetTop +
    last.offsetHeight +
    (Number.parseFloat(getComputedStyle(last).marginBottom) || 0)
  const inset = Math.max(0, Math.floor((slot.clientHeight - (bottom - top)) / 2))
  if (inset >= pad) return
  const padding = `${inset}px`
  apply(slot, FIT_BLOCK_PADDING, padding)
  // Author CSS can override the default on either edge. Keep the authored result in that case.
  if (style.paddingTop !== padding || style.paddingBottom !== padding) restore(slot)
}

export function fitSlot(slot: HTMLElement) {
  restore(slot)
  // A slot that is not laid out, as in a hidden pane, has nothing to measure.
  if (slot.clientHeight === 0) return
  // Its tables take their column widths at the authored size, before any text is made smaller.
  fitTablesIn(slot, slot)
  fitCenteredPadding(slot)
  const over = overflows(slot)
  if (prefersOneLine(slot) && fitOnOneLine(slot, over)) return
  if (!over) return
  // A page's subtitle and the label over its title keep their size. More space is an explicit
  // geometry edit; overflowing text is reported rather than made small or rewritten (LANG-010).
  if (KEEPS_SIZE.has(slot.dataset.tag ?? '') || KEEPS_SIZE.has(slot.dataset.role ?? '')) return
  const style = getComputedStyle(slot)
  // Its list items close up first, from the wide gap towards the tight one; the text is made
  // smaller only if it still runs out with them as close as they go.
  if (hasTightenableGaps(slot, style)) {
    tighten(slot, 0)
    if (!overflows(slot)) {
      largestFitting(slot, 0, 1, (share) => tighten(slot, share))
      return
    }
  }
  const sizes = textSizes(slot)
  largestFitting(slot, SMALLEST, 1, (share) => scale(slot, sizes, share))
}

/**
 * Sets a slide's footnotes on one line when they stand on it at their size, or at no less than
 * `ONE_LINE_REFERENCES_MIN` of it, at the largest share that keeps them there (THM-024). Returns
 * whether they are on one line; if not, they are put back at their size for ordinary fitting.
 * Made smaller only to stand on one line, they are marked `data-fit-line`; made smaller while
 * they also ran out of their slot at full size, `data-fit`, as any text made smaller to fit.
 */
function fitOnOneLine(slot: HTMLElement, over: boolean) {
  if (!over && onOneLine(slot)) return true
  const sizes = textSizes(slot)
  const written = slot.getAttribute('style')
  const name: Mark = over ? 'fit' : 'fitLine'
  const set = (share: number) => scale(slot, sizes, share, name)
  set(ONE_LINE_REFERENCES_MIN)
  if (!onOneLine(slot)) {
    restore(slot)
    // Not even an empty `style` attribute is left behind.
    if (written === null) slot.removeAttribute('style')
    else slot.setAttribute('style', written)
    return false
  }
  largestFitting(slot, ONE_LINE_REFERENCES_MIN, 1, set, () => onOneLine(slot))
  return true
}
