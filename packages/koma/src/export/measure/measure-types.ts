import type { MathFont } from '../../core/lang/css/theme-settings'
import type { HeadShape, HeadSize, Side } from '../../core/lang/semantics/elements/koma-line'
import type { MathLook } from '../../render/math/math-engine'
import type { BoxLook } from '../look'
import type { EntranceTiming, TurnTiming } from '../measure-motion'
import type { Paragraph, Table } from '../paragraphs'
import type { PptxPalette } from '../pptx/pptx-palette'
import type { HorizontalRule, Panel } from './frame-panels'

/** A text frame of an exported slide, in logical pixels (EXP-002). */
export interface Frame {
  entrance?: EntranceTiming
  x: number
  y: number
  w: number
  h: number
  /** Turn in degrees, for a box. */
  r: number
  paragraphs: Paragraph[]
  /** Its display formulas and diagrams, which are pictures of their own. */
  pictures: Picture[]
  /** For the page number: PowerPoint's own slide number, in the place and size it is drawn (LYT-009). */
  field?: 'slide-number'
  /** For a value: one line, measured tight, so it must not wrap where PowerPoint's type is wider. */
  oneLine?: true
  /**
   * For a frame held by its bottom, as a footer is, so more text in PowerPoint goes up (THM-011),
   * or a column or the body frame whose `align-content` centres or ends its content (LANG-023).
   */
  anchor?: 'middle' | 'bottom'
  /**
   * For a frame centring text alone by its glyphs (RND-016): its text box's top and bottom
   * insets, in logical pixels, which put the glyphs' middle where it is drawn once PowerPoint
   * centres the text between them.
   */
  glyph?: { top: number; bottom: number }
  /**
   * How far below the frame's top its text box starts, when its text is drawn lower than what
   * it holds above it, as a figure's caption is under its picture (LANG-004).
   */
  textTop?: number
  /** For a box: its fill, line and outline as drawn (EXP-002). */
  look?: BoxLook
  /** Its tables, which PowerPoint has as tables of their own (EXP-002). */
  tables?: Table[]
  /** The panels behind its code (EXP-002). */
  panels?: Panel[]
  /** Its horizontal rules, which PowerPoint has as lines (LANG-011). */
  rules?: HorizontalRule[]
  /** The element's id, which a PowerPoint connector names to hold on to it (INS-010). */
  name?: string
  /** For a line: the PowerPoint connector it is (INS-010, INS-011). */
  connector?: Connector
  /** For a curve: the freeform it is (LANG-031). */
  curve?: CurveShape
  /**
   * Written from flow columns where it is drawn: its text no longer flows on into the next
   * column in PowerPoint (LYT-023).
   */
  flowColumn?: true
}

/**
 * A curve as PowerPoint draws it (LANG-031): a freeform through its points on the page, in runs
 * broken where its formula has no value, with its heads, colour, width and dash as drawn.
 */
export interface CurveShape {
  runs: [number, number][][]
  heads: [Head, Head]
  sizes: [HeadSize, HeadSize]
  color: string
  width: number
  dash?: number[]
  /** The stroke's alpha as drawn, when it is faded (INS-010); opaque when absent. */
  opacity?: number
  /** No line, only its fill (`stroke=none` or a width of 0). */
  noStroke?: true
  /** The area under it, as rings on the page, its colour and alpha (LANG-031). */
  fill?: { rings: [number, number][][]; color: string; alpha?: number }
}

/** The head shapes a line draws, at its start and at its end (INS-011). */
export type Head = HeadShape | 'none'

/**
 * A line as PowerPoint draws it (INS-010): from one end to the other in logical pixels, each
 * connected end held by the element it meets, at the side it meets it, with its heads, colour,
 * width and dash as drawn.
 */
export interface Connector {
  x1: number
  y1: number
  x2: number
  y2: number
  from?: { id: string; side: Side }
  to?: { id: string; side: Side }
  heads: [Head, Head]
  /** The size of the head at each end (INS-011); medium when not given. */
  sizes?: [HeadSize, HeadSize]
  color: string
  width: number
  /** Dash and gap lengths in logical pixels, or none for a solid line. */
  dash?: number[]
  /** The stroke's alpha as drawn, when the line is faded (INS-010); opaque when absent. */
  opacity?: number
  /** For an elbow line (INS-012): the sides its ends leave and meet, `-` at a point. */
  elbow?: [Side | '-', Side | '-']
  /** Curving along the elbow's plan rather than turning at right angles (INS-012). */
  curved?: boolean
  /**
   * The points a line through more than two goes through, on the page, its ends first and last
   * (INS-015): PowerPoint has it as a freeform, not a connector.
   */
  points?: [number, number][]
  /** A curve through its points (INS-015): the freeform's pieces are cubic. */
  smooth?: boolean
  /**
   * How many of its ends meet a box off the middle of a side, which PowerPoint places where drawn
   * but does not hold to the box (INS-014); the export says so once for the deck.
   */
  unheld?: 1 | 2
  /**
   * The line's label as drawn (INS-017, EXP-010): exported as a text box grouped (`p:grpSp`)
   * with the line.
   */
  label?: {
    x: number
    y: number
    w: number
    h: number
    paragraphs: Paragraph[]
  }
}

/** What a picture shows: a display formula in its colour, or a diagram's drawing. */
export type PictureContent =
  | {
      kind: 'formula'
      tex: string
      color: string
      look?: MathLook | undefined
      /** The font an element around it chose (RND-003); the deck's when unset. */
      font?: MathFont | undefined
    }
  /** What the diagram says of itself (Mermaid's accTitle and accDescr), never its source. */
  | { kind: 'diagram'; svg: string; description: string }
  /** A chart, which PowerPoint has as a chart of its own (CHT-004). */
  | ChartContent

/** A chart as drawn (CHT-004): what it draws, and the colours, text and face it is drawn in. */
export interface ChartContent {
  kind: 'chart'
  spec: import('../../core/lang/semantics/charts/chart-spec').ChartSpec
  /** Its formulas, to be written through PowerPoint's points. */
  programs?: { f: string; d: Readonly<Record<string, string>> }[] | undefined
  /** Each series' colour as drawn, in order, as six hex digits with `#`. */
  colours: string[]
  pointColour?: string
  textColour: string
  /** Its text's size, in logical pixels. */
  fontSize: number
  font?: string | undefined
}

/** A chart as drawn, in logical pixels. */
export type ChartPicture = ChartContent & { x: number; y: number; w: number; h: number; r: number }

/** A picture as drawn, in logical pixels and degrees. */
export type Picture = PictureContent & {
  x: number
  y: number
  w: number
  h: number
  r: number
  opacity?: number
  /** How it enters, when it is in an item its frame shows one at a time (LANG-045, EXP-009). */
  entrance?: EntranceTiming
}

/** A picture file as drawn (AST-007): its source, its words, and its place in logical pixels. */
export interface DrawnImage {
  entrance?: EntranceTiming
  opacity?: number
  src: string
  /** Its words as written: empty when the author calls it decoration, undefined when none are. */
  alt: string | undefined
  x: number
  y: number
  w: number
  h: number
  /** Whether it is cut to fill its place, as a photo beside a body is (LYT-014), rather than shown whole. */
  cover: boolean
  /** Its own height to width, which says how much of it a cut leaves. */
  ratio: number
  /**
   * The shares cut off its sides, for a figure's crop (LANG-004, 7m): the place is then that of
   * the part shown, and PowerPoint keeps the whole picture, cut to it.
   */
  crop?: { top: number; right: number; bottom: number; left: number }
}

/** A rule a ruled split draws between two regions (LANG-023), from one end to the other. */
export interface SplitRule {
  entrance?: EntranceTiming
  x1: number
  y1: number
  x2: number
  y2: number
  width: number
  color: string
}

/** The line along one edge of the page (PAGE-008), as drawn: solid, in logical pixels. */
export interface PageEdge {
  side: 'top' | 'right' | 'bottom' | 'left'
  color: string
  width: number
}

/**
 * What the theme draws behind every page of one layout (THM-016), measured once: PowerPoint has
 * it on that slide layout, and each slide of it shows it from there.
 */
export interface MeasuredLayout {
  name: string
  frames: Frame[]
  splitRules?: SplitRule[]
  images: DrawnImage[]
}

export interface MeasuredSlide {
  palette?: PptxPalette
  transition?: TurnTiming
  /** Its layout's decorations, the same for every slide of the layout. */
  layout?: MeasuredLayout
  /** The page's colour, as six hex digits (EXP-002). */
  background?: string
  /** The lines along the page's edges (PAGE-008), drawn under all on it. */
  edges?: PageEdge[]
  frames: Frame[]
  /** The rules ruled splits draw between their regions, which PowerPoint has as lines. */
  splitRules?: SplitRule[]
  /** Its pictures, in the order they are drawn, behind its text. */
  images: DrawnImage[]
  notes: string
  noteRuns?: readonly import('../pptx/pptx-notes').NoteRun[]
}
