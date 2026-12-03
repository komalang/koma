/**
 * Whether a callout's marker column is too wide for it (LANG-028): wider than a quarter of the
 * callout's inner width, the room between its padding edges, the column included. A narrow
 * callout leaves its content a strip beside its icon; `koma check --layout` says `long-marker`
 * so its author can widen it.
 */
export function longMarker(column: number, inner: number): boolean {
  return inner > 0 && column > inner / 4
}

/**
 * A drawn callout's marker column and inner width, in its own pixels: the column from its
 * `--koma-marker-column`, the inner width as its width less its padding outside the column.
 */
export function markerRoom(callout: HTMLElement): { column: number; inner: number } {
  const style = getComputedStyle(callout)
  const column = Number.parseFloat(style.getPropertyValue('--koma-marker-column')) || 0
  const start = Number.parseFloat(style.paddingInlineStart) || 0
  const end = Number.parseFloat(style.paddingInlineEnd) || 0
  return { column, inner: callout.clientWidth - (start - column) - end }
}
