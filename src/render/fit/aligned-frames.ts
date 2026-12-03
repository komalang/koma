import { type Roots, within } from './roots'

/** How an `align-content` value places content down its frame, if not from the top. */
export function alignOf(value: string): 'center' | 'end' | undefined {
  if (/\bcenter\b/.test(value)) return 'center'
  if (/\b(?:end|flex-end)\b/.test(value)) return 'end'
  return undefined
}

/**
 * Marks each column and body frame whose `align-content` (its own style's or its theme's)
 * centres or ends its content `data-align` (LANG-023). Holding its content as a block, the
 * property itself moves it; holding a split or a lone stretched box or picture, the frame is a
 * flex column, where only the mark moves it. Either way the mark takes the last block's space
 * below away, so what is centred or ended is the content as seen.
 */
export function markAlignedFrames(root: Roots) {
  const frames = within(root, '.slide .koma:is([data-tag="col"], [data-tag="main"])')
  // Read every frame's style before marking any, so its style is worked out once (SRC-004): a
  // mark does not change `align-content`.
  const aligns = frames.map((frame) => alignOf(getComputedStyle(frame).alignContent))
  frames.forEach((frame, i) => {
    const align = aligns[i]
    if (frame.dataset.align === align) return
    if (align) frame.dataset.align = align
    else delete frame.dataset.align
  })
}
