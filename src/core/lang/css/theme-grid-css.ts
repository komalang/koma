/**
 * The CSS of a layout grid made from a theme's samples (THM-023): the rows of the page's body, the
 * page's top padding and the footer band's least height, so that a page whose frames hold one line
 * draws each frame exactly where its sample is.
 */
import { rewritePageGrids } from '../format/page-grid-migration'

/** A frame as a sample places it, in px of a page `height` tall, or in % of it. */
export interface SampleFrame {
  slot: string
  y: number
  h: number
  unit: 'px' | '%'
}

/**
 * An offset down the page as the browser lays it out: px, or a share of the page's height, each
 * cut down to a 64th of a pixel as a position is, so a grid's rows end where the frames did.
 */
const offset = (value: number, unit: 'px' | '%', row = false) =>
  unit === 'px'
    ? `${value}px`
    : row
      ? `round(down,${Number(value.toFixed(4))}%,1px/64)`
      : `round(down,var(--page-height,1080px)*${String(Number((value / 100).toFixed(6))).replace(/^0\./, '.')},1px/64)`

/** A sum of lengths, written as one: terms with their signs, `0px` when there are none. */
function sum(terms: readonly [1 | -1, string][]): string {
  const kept = terms.filter(([, term]) => term !== '0px')
  if (kept.length === 0) return '0px'
  const [first, ...rest] = kept
  if (rest.length === 0 && first?.[0] === 1 && /^[\d.]+px$/.test(first[1])) return first[1]
  const px = kept.every(([, term]) => /^[\d.]+px$/.test(term))
  if (px) {
    const total = kept.reduce((n, [sign, term]) => n + sign * Number.parseFloat(term), 0)
    return `${Number(total.toFixed(6))}px`
  }
  return `calc(${kept.map(([sign, term], i) => `${i === 0 ? (sign < 0 ? '0px - ' : '') : sign < 0 ? ' - ' : ' + '}${term}`).join('')})`
}

/**
 * The CSS of a layout's grid from its samples (THM-023): the frames `top` under each other from
 * the page's top, each at least its sample's height and growing with its text; `fill` taking what
 * is left; `bottom` the frames stacked from the bottom up, each its own row. Every row is cut as
 * the browser cuts a sample's top and height, so a page whose frames hold one line draws each
 * frame exactly where its sample is.
 */
export function gridCss(
  layout: string,
  top: readonly SampleFrame[],
  bottom: readonly SampleFrame[],
  fill?: SampleFrame,
  /** Frames below the last bottom frame, in the last row, each at its sample's distance and height. */
  tail: readonly SampleFrame[] = [],
  fallback = true,
): string {
  const rows: string[] = []
  const placed = new Map<string, string[]>()
  const set = (slot: string, declaration: string) =>
    placed.set(slot, [...(placed.get(slot) ?? []), declaration])
  /** Where the rows so far end: the last frame, by its cut top and cut height. */
  // A row's `%` is of the page's height, as a cut position's is; an item's is not, so its
  // margins and heights name the page's height.
  let row = true
  const gapTo = (frame: SampleFrame) =>
    sum([
      [1, offset(frame.y, frame.unit, row)],
      ...ends(endFrame).map(([sign, term]): [1 | -1, string] => [-sign as 1 | -1, term]),
    ])
  const ends = (frame: SampleFrame | undefined): [1 | -1, string][] =>
    frame
      ? [
          [1, offset(frame.y, frame.unit, row)],
          [1, offset(frame.h, frame.unit, row)],
        ]
      : []
  let endFrame: SampleFrame | undefined
  for (const frame of top) {
    const gap = gapTo(frame)
    if (gap !== '0px' || rows.length === 0) rows.push(gap)
    rows.push(`minmax(${offset(frame.h, frame.unit, true)},auto)`)
    set(frame.slot, `grid-row: ${rows.length}`)
    endFrame = frame
  }
  if (fill) {
    const gap = gapTo(fill)
    if (gap !== '0px') rows.push(gap)
  }
  rows.push('minmax(0,1fr)')
  const filled = rows.length
  if (fill) {
    set(fill.slot, `grid-row: ${filled}`)
    endFrame = fill
  }
  for (const [index, frame] of bottom.entries()) {
    rows.push('auto')
    set(frame.slot, `grid-row: ${rows.length}`)
    set(frame.slot, `min-height: ${offset(frame.h, frame.unit)}`)
    const next = bottom[index + 1]
    endFrame = frame
    if (next) {
      row = false
      const gap = gapTo(next)
      row = true
      if (gap !== '0px') set(next.slot, `margin-block-start: ${gap}`)
    }
  }
  const lastRow = rows.length + 1
  for (const frame of tail) {
    set(frame.slot, `grid-row: ${lastRow}`)
    set(frame.slot, 'align-self: start')
    row = false
    const gap = gapTo(frame)
    row = true
    if (gap !== '0px') set(frame.slot, `margin-block-start: ${gap}`)
    set(frame.slot, `height: ${offset(frame.h, frame.unit)}`)
  }
  if (fill || bottom.length)
    rows.push(
      sum([
        [1, '100%'],
        ...ends(endFrame).map(([sign, term]): [1 | -1, string] => [-sign as 1 | -1, term]),
      ]),
    )
  else if (filled === rows.length) rows.pop()
  // A cut used more than once is written once, as a variable of the page: substituted where it
  // is used, so a row's `%` is still of the page's height.
  const lines = [
    `grid-template-rows: ${rows.join(' ')}`,
    ...[...placed].map(([slot, declarations]) => `${slot} { ${declarations.join('; ')}; }`),
  ]
  const cuts = new Map<string, number>()
  for (const line of lines)
    for (const [cut] of line.matchAll(/round\(down,[^()]*(?:\([^()]*\)[^()]*)*\)/g))
      cuts.set(cut, (cuts.get(cut) ?? 0) + 1)
  const named = [...cuts]
    .filter(([, count]) => count > 1)
    .map(([cut], i) => [cut, `--koma-g${i + 1}`])
  const short = (line: string) =>
    named.reduce((text, [cut, name]) => text.replaceAll(cut as string, `var(${name})`), line)
  const [template, ...frames] = lines.map(short)
  const vars = named.map(([cut, name]) => `${name}: ${cut}; `).join('')
  const css = [
    `@layout ${layout} {`,
    `  page { ${vars}display: grid; ${template}; }`,
    ...frames.map((line) => `  ${line}`),
    '}',
  ].join('\n')
  // Made as rows of the whole page, then written for the body as `koma format --write` writes a
  // former page grid: the leading row is the top padding, the closing one the footer's room.
  return rewritePageGrids(fallback ? withRoundFallback(css) : css)
}

/** A cut, `round(down, length, 1px/64)`, with the length it rounds. */
const CUT = /round\(down,((?:[^()]|\((?:[^()]|\([^()]*\))*\))*),1px\/64\)/g

/**
 * `css` followed by the same rules for a browser without CSS `round()` (Chromium before 125,
 * ADR theme-cascade-layer.md): each cut is its plain length, which on a 1080 px page is the same
 * 64th of a pixel, so the grid is never dropped (THM-023).
 */
function withRoundFallback(css: string): string {
  return `${css}\n@supports not (height: round(down, 1px, 1px)) {\n${css
    .replace(CUT, 'calc($1)')
    .split('\n')
    .map((line) => `  ${line}`)
    .join('\n')}\n}`
}
