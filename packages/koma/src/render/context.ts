import type { PictureSize } from '../core/model/resources/picture-size'

export interface VectorImages extends ReadonlyMap<string, string> {
  readonly localOnly?: boolean | undefined
  /** Local paths known to be unavailable must never fall back to an unrelated URL. */
  readonly unavailable?: ReadonlySet<string> | undefined
  /**
   * Pictures of the folder still arriving, by path, with their size once their first bytes are
   * in: each is drawn as an empty stand-in of that size until it comes (GH-004). Null: it will
   * not come, and is drawn as missing.
   */
  readonly arriving?: ReadonlyMap<string, PictureSize | null | undefined> | undefined
  readonly vectors?: ReadonlyMap<string, string>
  readonly vectorErrors?: ReadonlyMap<string, string>
  readonly ready?: Promise<void>
}

/** What every renderer needs besides the node it draws. */
export interface RenderContext {
  mathRenderer?: import('./math/math-engine').MathRenderer | undefined
  /** Parsed, capability-scoped CSV snapshots, indexed by document-relative path. */
  tables?:
    | ReadonlyMap<string, import('../core/lang/semantics/charts/csv').CsvTableResult>
    | undefined
  /** The slide's Markdown; node positions index into it. */
  text: string
  /** The deck file's URL, against which relative image paths resolve (RND-006). */
  base?: string | undefined
  /** Images of an opened folder by their path in it, as local URLs (RND-006). */
  images?: VectorImages | undefined
  /** The labels of the slide's footnotes, so a mark with no note is drawn as written (LYT-012). */
  footnotes?: ReadonlySet<string> | undefined
  /** Canonical page labels, also used by the in-place editing preview. */
  footnoteLabels?: ReadonlyMap<string, string> | undefined
  /** False for what is drawn but is not the text being shown, as a master's boxes (MST-003): no ranges. */
  ranges?: boolean
  /** LANG-017 offsets Koma prose and element headings from the document's title. */
  headingScope?: import('../core/lang/parser/line-marks').HeadingScope
  /** Set while drawing raw HTML: trusted output (math) is kept aside here until it is sanitised. */
  slots?: string[]
  /** Set inside a table cell: a dash between two digits does not break the run (TBL-002). */
  tableCell?: boolean
  /** The paragraph is written in Japanese, so a Latin word is kept whole at its hyphens. */
  japanese?: boolean
  /** The step each node of the page appears on, and the effect of each that enters (LANG-045). */
  steps?: ReadonlyMap<import('../core/lang/tree').Node, number>
  entrances?: ReadonlyMap<
    import('../core/lang/tree').Node,
    import('../core/lang/semantics/elements/motion').StepEffect
  >
}
