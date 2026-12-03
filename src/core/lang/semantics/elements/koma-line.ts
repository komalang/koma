import { elementStyleValue, HEAD_SHAPES, HEAD_SIZES } from '../../css/element-style'
import { attr, type Node, text } from '../../tree'

export const LINE_END_KEYS = ['x1', 'y1', 'x2', 'y2'] as const
type EndKey = (typeof LINE_END_KEYS)[number]

/** The sides of a box a connected line meets (INS-010). */
export const SIDES = ['top', 'right', 'bottom', 'left'] as const

/** The ways a line goes from one end to the other (INS-012): straight, or turning at right angles. */
const ROUTES = ['straight', 'elbow', 'curve'] as const
export type Route = (typeof ROUTES)[number]
export type Side = (typeof SIDES)[number]

/** The box an end of a line is connected to, by its id, and the side it meets, if written. */
export interface LineTarget {
  id: string
  side?: Side
  /**
   * Where on its side the end meets the box, as a share of the side from its top or left end;
   * the middle, 0.5, when not written (`from-at`, `to-at`, INS-014).
   */
  at?: number
}

/** The attributes that connect each end, and the coordinates they win over (INS-010). */
export const LINE_ENDS = [
  { key: 'from', side: 'from-side', at: 'from-at', x: 'x1', y: 'y1' },
  { key: 'to', side: 'to-side', at: 'to-at', x: 'x2', y: 'y2' },
] as const

/** A point of a line with more than two (INS-015), in logical px: `[x, y]`. */
export type LinePoint = [number, number]

/**
 * A line's point list as written (INS-015): pairs `x,y` in logical px, apart by spaces, as SVG's
 * `points` (`points="100,200 300,260 500,200"`). Undefined when a pair cannot be read.
 */
export function readLinePoints(written: string): LinePoint[] | undefined {
  const number = '[-+]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)'
  const pair = new RegExp(`^(${number}),(${number})$`)
  const read: LinePoint[] = []
  for (const token of written.trim().split(/\s+/u)) {
    const found = pair.exec(token)
    if (!found) return undefined
    const x = Number(found[1])
    const y = Number(found[2])
    if (!Number.isFinite(x) || !Number.isFinite(y)) return undefined
    read.push([x, y])
  }
  return read
}

/** A point list written as a Koma value list (LANG-037, INS-015). */
export const writeLinePointList = (points: readonly (readonly [number, number])[]) =>
  `(${points.map(([x, y]) => `(${Math.round(x * 10) / 10}, ${Math.round(y * 10) / 10})`).join(', ')})`

/**
 * What a line written with `points` does not take (INS-015): its ends' coordinates, which the
 * first and last points are, and the boxes and routes of a connected line.
 */
export const POINTS_IGNORE = [
  'x1',
  'y1',
  'x2',
  'y2',
  'from',
  'to',
  'from-side',
  'to-side',
  'from-at',
  'to-at',
  'route',
] as const

/** `#id` as the id it names, or undefined when it is not one. */
const targetId = (written: string | undefined) =>
  written !== undefined && /^#[\p{L}\p{N}_][\p{L}\p{N}_-]*$/u.test(written)
    ? written.slice(1)
    : undefined

/** The side of a line its label sits on, relative to its direction (INS-018). */
const LABEL_SIDES = ['left', 'right'] as const
export type LabelSide = (typeof LABEL_SIDES)[number]

/** A line as read (INS-004, INS-010, INS-015, INS-018): what it is, where, and what could not be read. */
export interface KomaLineRead {
  line: {
    x1: number
    y1: number
    x2: number
    y2: number
    arrow: 'start' | 'end' | 'both' | 'none'
    from?: LineTarget
    to?: LineTarget
    route?: 'elbow' | 'curve'
    points?: LinePoint[]
    smooth?: true
    /** Explicit share along the line's length (0..1) from `label-at=N%` (INS-018). */
    labelAt?: number
    /** Explicit side relative to the line's direction from `label-side=left|right` (INS-018). */
    labelSide?: LabelSide
  }
  layout: { x: number; y: number; w: number; h: number }
  problems: string[]
  /** Invalid `label-at` or `label-side` values (INS-018): warned, but the line still draws. */
  labelProblems: string[]
  overridden: EndKey[]
  /** What a line written with `points` also has, which has no effect (INS-015). */
  pointsWin: string[]
}

/** Read `label-at` (`0%`..`100%`) and `label-side` (`left`|`right`) without failing the line (INS-018). */
function readLabelPlacement(node: Node): {
  labelAt?: number
  labelSide?: LabelSide
  labelProblems: string[]
} {
  const labelProblems: string[] = []
  let labelAt: number | undefined
  const at = attr(node, 'label-at')
  if (at !== undefined) {
    if (
      at.type === 'length' &&
      at.unit === '%' &&
      Number.isFinite(at.n) &&
      at.n >= 0 &&
      at.n <= 100
    )
      labelAt = at.n / 100
    else labelProblems.push('label-at')
  }
  let labelSide: LabelSide | undefined
  if (attr(node, 'label-side') !== undefined) {
    const side = text(node, 'label-side')
    if (side === 'left' || side === 'right') labelSide = side
    else labelProblems.push('label-side')
  }
  return {
    ...(labelAt === undefined ? {} : { labelAt }),
    ...(labelSide === undefined ? {} : { labelSide }),
    labelProblems,
  }
}

/**
 * A line's ends (INS-004) and what they are connected to (INS-010). An end is a point in logical
 * px (`x1 y1`, `x2 y2`), or a box on the same page (`from=#a`, `to=#b`), met on a side the line
 * chooses or `from-side` and `to-side` give. A connected end wins over its coordinates, which are
 * reported in `overridden`; until the box is found, its point is 0. Written with `points`, it goes
 * through them instead (INS-015).
 */
export function readKomaLine(node: Node): KomaLineRead {
  const many = readManyPoints(node)
  if (many) return many
  const problems: string[] = []
  const overridden: EndKey[] = []
  const targets: { from?: LineTarget; to?: LineTarget } = {}
  for (const end of LINE_ENDS) {
    if (attr(node, end.key) === undefined) continue
    const id = targetId(text(node, end.key))
    if (id === undefined) {
      problems.push(end.key)
      continue
    }
    const target: LineTarget = { id }
    const side = text(node, end.side)
    if (side !== undefined) {
      if ((SIDES as readonly string[]).includes(side)) target.side = side as Side
      else problems.push(end.side)
    }
    // A place along the side, as a share of it from its top or left end (INS-014).
    const along = attr(node, end.at)
    if (along !== undefined) {
      if (along.type === 'length' && along.unit === '%' && along.n >= 0 && along.n <= 100)
        target.at = along.n / 100
      else problems.push(end.at)
    }
    targets[end.key] = target
    for (const key of [end.x, end.y]) if (attr(node, key) !== undefined) overridden.push(key)
  }
  const connected = (key: EndKey) =>
    (key === 'x1' || key === 'y1' ? targets.from : targets.to) !== undefined
  const end = (key: EndKey) => {
    if (connected(key)) return 0
    const v = attr(node, key)
    if (v?.type === 'length' && v.unit === 'px' && Number.isFinite(v.n)) return v.n
    problems.push(key)
    return 0
  }
  const x1 = end('x1'),
    y1 = end('y1'),
    x2 = end('x2'),
    y2 = end('y2')
  const arrow = text(node, 'arrow')
  if (attr(node, 'arrow') !== undefined && arrow !== 'start' && arrow !== 'end' && arrow !== 'both')
    problems.push('arrow')
  const heads: 'start' | 'end' | 'both' | 'none' =
    arrow === 'start' || arrow === 'end' || arrow === 'both' ? arrow : 'none'
  // A route not known is reported, and the line goes straight.
  const written = text(node, 'route')
  if (written !== undefined && !(ROUTES as readonly string[]).includes(written))
    problems.push('route')
  const route: Route = written === 'elbow' || written === 'curve' ? written : 'straight'
  const label = readLabelPlacement(node)
  return {
    line: {
      x1,
      y1,
      x2,
      y2,
      arrow: heads,
      ...targets,
      ...(route === 'straight' ? {} : { route }),
      ...(label.labelAt === undefined ? {} : { labelAt: label.labelAt }),
      ...(label.labelSide === undefined ? {} : { labelSide: label.labelSide }),
    },
    layout: lineLayout({ x1, y1, x2, y2 }),
    problems,
    labelProblems: label.labelProblems,
    overridden,
    pointsWin: [],
  }
}

/**
 * A line through more than two points (INS-015), written with `points`: its first and last
 * points are its ends, and `.smooth` draws it as a curve through them. It takes no coordinates of
 * its ends, boxes or route, which are reported in `pointsWin` and have no effect. Undefined for a
 * line written without `points`.
 */
function readManyPoints(node: Node): KomaLineRead | undefined {
  const written = attr(node, 'points')
  if (written === undefined) return undefined
  const problems: string[] = []
  // A list `((x, y), …)` reads as the text written before lists (LANG-037).
  const value = text(node, 'points')
  const list = value === undefined ? undefined : readLinePoints(value)
  const points = list && list.length >= 2 ? list : undefined
  if (!points) problems.push('points')
  const pointsWin = POINTS_IGNORE.filter((key) => attr(node, key) !== undefined)
  const arrow = text(node, 'arrow')
  if (attr(node, 'arrow') !== undefined && arrow !== 'start' && arrow !== 'end' && arrow !== 'both')
    problems.push('arrow')
  const heads: 'start' | 'end' | 'both' | 'none' =
    arrow === 'start' || arrow === 'end' || arrow === 'both' ? arrow : 'none'
  const drawn = points ?? [
    [0, 0],
    [0, 0],
  ]
  const [x1, y1] = drawn[0] as LinePoint
  const [x2, y2] = drawn.at(-1) as LinePoint
  const smooth = (text(node, 'class') ?? '').split(/\s+/u).includes('smooth')
  const label = readLabelPlacement(node)
  return {
    line: {
      x1,
      y1,
      x2,
      y2,
      arrow: heads,
      points: drawn,
      ...(smooth ? { smooth: true as const } : {}),
      ...(label.labelAt === undefined ? {} : { labelAt: label.labelAt }),
      ...(label.labelSide === undefined ? {} : { labelSide: label.labelSide }),
    },
    layout: pointsLayout(drawn),
    problems,
    labelProblems: label.labelProblems,
    overridden: [],
    pointsWin: [...pointsWin],
  }
}

/** The rectangle around a line's points, which is where it is placed (INS-015). */
function pointsLayout(points: readonly (readonly [number, number])[]) {
  const xs = points.map(([x]) => x)
  const ys = points.map(([, y]) => y)
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }
}

/** The rectangle around a line's ends, which is where it is placed. */
export const lineLayout = ({
  x1,
  y1,
  x2,
  y2,
}: {
  x1: number
  y1: number
  x2: number
  y2: number
}) => ({
  x: Math.min(x1, x2),
  y: Math.min(y1, y2),
  w: Math.abs(x2 - x1),
  h: Math.abs(y2 - y1),
})

/** The ids a page's elements have, at any depth. */
export function pageIds(page: Node): Set<string> {
  const ids = new Set<string>()
  const walk = (n: Node) => {
    const id = text(n, 'id')
    if (id) ids.add(id)
    for (const child of n.children) if (typeof child !== 'string') walk(child)
  }
  walk(page)
  return ids
}

/**
 * The ids a page's lines point at with `from=#id` or `to=#id` (INS-010), found or not. An id
 * written for a box must not be one of these, or a line that pointed at nothing would start
 * pointing at that box without being written.
 */
export function pageReferences(page: Node): Set<string> {
  const ids = new Set<string>()
  const walk = (n: Node) => {
    for (const key of ['from', 'to']) {
      const at = text(n, key)
      if (at?.startsWith('#') && at.length > 1) ids.add(at.slice(1))
    }
    for (const child of n.children) if (typeof child !== 'string') walk(child)
  }
  walk(page)
  return ids
}

export type HeadShape = (typeof HEAD_SHAPES)[number]
export type HeadSize = (typeof HEAD_SIZES)[number]

/** The class that gives both of a line's heads a shape (INS-011). */
const HEAD_CLASSES: Record<string, HeadShape> = {
  'stealth-head': 'stealth',
  'open-head': 'open',
  'dot-head': 'dot',
  'diamond-head': 'diamond',
}

/** The shape its classes give both of a line's heads (INS-011): the last one named, or a triangle. */
export const classHeadShape = (classes: readonly string[]): HeadShape =>
  classes.flatMap((name) => HEAD_CLASSES[name] ?? []).at(-1) ?? 'triangle'

/** `value`, read as one of `words`, or undefined when it is none of them. */
function oneOf<T extends string>(words: readonly T[], value: string | undefined): T | undefined {
  const written = value?.trim().toLowerCase()
  return (words as readonly string[]).includes(written ?? '') ? (written as T) : undefined
}

/**
 * The shape of a line's head at each end (INS-011): a triangle, or the shape its class names, or
 * the one its `style` gives that end with `--head-start` or `--head-end`, which wins.
 */
export function lineHeadShapes(
  classes: readonly string[],
  style: string,
): { start: HeadShape; end: HeadShape } {
  const base = classHeadShape(classes)
  const own = (property: string) => oneOf(HEAD_SHAPES, elementStyleValue(style, property)) ?? base
  return { start: own('--head-start'), end: own('--head-end') }
}

/**
 * The size of a line's head at each end (INS-011): `lg`, or the size `--head-size` gives both,
 * or the one `--head-start-size` or `--head-end-size` gives that end, which wins.
 */
export function lineHeadSizes(style: string): { start: HeadSize; end: HeadSize } {
  const base = oneOf(HEAD_SIZES, elementStyleValue(style, '--head-size')) ?? 'lg'
  const own = (property: string) => oneOf(HEAD_SIZES, elementStyleValue(style, property)) ?? base
  return { start: own('--head-start-size'), end: own('--head-end-size') }
}
