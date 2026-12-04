/** Where a box sits, in logical pixels of the page (FMT-007, FMT-008). */
export interface BoxLayout {
  x?: number
  y?: number
  w?: number
  h?: number
  r?: number
  z?: number
}

/** The kinds of shape (LANG-041): a `[shape]` is a rectangle unless its `type` is `ellipse`. */
type Shape = import('../lang/semantics/elements/shape').ShapeType

/** Where a line's arrow heads are (INS-004). */
export const ARROWS = ['none', 'start', 'end', 'both'] as const
export type Arrow = (typeof ARROWS)[number]

/**
 * A line from one end to the other, in logical pixels, with its arrow heads (INS-004), and the
 * boxes its ends are connected to (INS-010).
 */
interface LineEnds {
  x1: number
  y1: number
  x2: number
  y2: number
  arrow: Arrow
  /**
   * The points it goes through, its ends first and last, when written with `points` (INS-015);
   * such a line connects no boxes and takes no route.
   */
  points?: [number, number][]
  /** Drawn as a curve through its points, by the class `.smooth` (INS-015). */
  smooth?: true
  /** How it goes between its ends, when not straight (INS-012). */
  route?: import('../lang/semantics/elements/koma-line').Route
  from?: import('../lang/semantics/elements/koma-line').LineTarget
  to?: import('../lang/semantics/elements/koma-line').LineTarget
  /** The side each connected end meets, as the model places it. */
  fromSide?: import('../lang/semantics/elements/koma-line').Side
  toSide?: import('../lang/semantics/elements/koma-line').Side
  /**
   * Set when a box it is connected to has no place of its own in the model (it sits in a flow,
   * or its height comes from its text): where it meets that box is known only once it is drawn.
   */
  drawn?: true
  /** Explicit share along the line's length (0..1) from `label-at=N%` (INS-018). */
  labelAt?: number
  /** Explicit side relative to the line's direction from `label-side=left|right` (INS-018). */
  labelSide?: import('../lang/semantics/elements/koma-line').LabelSide
}

/**
 * A curve drawn from a formula (LANG-031): its formula, the values its box's bottom and top
 * stand for, its heads, and its points from the box's top left, in runs broken where the
 * formula has no value.
 */
export interface CurveData {
  f: string
  domain: [number, number]
  range: [number, number]
  arrow: Arrow
  /** The area under it, closed at its baseline (LANG-031). */
  fill?: { color: string; opacity?: number; baseline: number }
  /** `stroke=none`: the fill alone, with no line and no heads (LANG-031). */
  stroke?: false
  /** The formula and the functions it reaches, as written, so the page can draw it again. */
  program: { f: string; d: Readonly<Record<string, string>> }
  runs: (readonly [number, number])[][]
}

export interface BoxAttributes {
  layout: BoxLayout
  /** The shape it is drawn as, for a `[shape]` (LANG-041). */
  shape?: Shape
  /** A rectangle's corner radius as written, in px or % of its shorter side (LANG-041). */
  radius?: { n: number; unit: 'px' | '%' }
  /** For a line rather than a box: its ends; its layout is the rectangle around them (INS-004). */
  line?: LineEnds
  /** For a curve: its formula and the points it is drawn through (LANG-031). */
  curve?: CurveData
  classes: string[]
  id?: string
  /** When the box appears while presenting, if not with the slide (FMT-016). */
  step?: number
  /** What could not be read, in words, so the box can still be shown and fixed. */
  problems: string[]
}
