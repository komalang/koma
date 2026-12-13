/** The preview toolbar's rules, kept apart from the DOM so they can be tested. */

/** Manual zoom factors, relative to the size that fits the slide in the panel. */
export const ZOOM_STEPS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2] as const
export type Zoom = 'fit' | number

/** The next manual zoom in `direction`; Fit counts as 100%. */
export function zoomStep(zoom: Zoom, direction: 1 | -1): number {
  const current = zoom === 'fit' ? 1 : zoom
  const steps = direction > 0 ? ZOOM_STEPS : [...ZOOM_STEPS].reverse()
  return (
    steps.find((step) => (direction > 0 ? step > current + 1e-6 : step < current - 1e-6)) ??
    (steps.at(-1) as number)
  )
}

export const zoomLabel = (zoom: Zoom): string =>
  zoom === 'fit' ? 'Fit' : `${Math.round(zoom * 100)}%`

/** The 0-based slide a typed page number names, clamped to the deck; nothing when not a number. */
export function parseJump(text: string, count: number): number | undefined {
  const value = text.trim()
  if (!/^\d+$/.test(value) || count < 1) return undefined
  return Math.min(Math.max(Number(value), 1), count) - 1
}

export type KeyCommand =
  | 'previous'
  | 'next'
  | 'first'
  | 'last'
  | 'zoom-in'
  | 'zoom-out'
  | 'zoom-reset'

export interface KeyLike {
  key: string
  metaKey: boolean
  ctrlKey: boolean
  altKey: boolean
  shiftKey: boolean
}

/** What a key press does in the preview (outside the page-number field). */
export function keyCommand(event: KeyLike, mac: boolean): KeyCommand | undefined {
  const command = mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey
  if (command && !event.altKey) {
    if (event.key === '=' || event.key === '+') return 'zoom-in'
    if (event.key === '-' || event.key === '_') return 'zoom-out'
    if (event.key === '0') return 'zoom-reset'
    return undefined
  }
  if (event.metaKey || event.ctrlKey || event.altKey) return undefined
  switch (event.key) {
    case 'ArrowLeft':
    case 'PageUp':
      return 'previous'
    case 'ArrowRight':
    case 'PageDown':
      return 'next'
    case 'Home':
      return 'first'
    case 'End':
      return 'last'
    default:
      return undefined
  }
}
