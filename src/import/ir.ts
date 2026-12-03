/**
 * The intermediate form every importer reads into (IO-010): a document another format wrote,
 * described as pages of elements with its binary assets and what could not be carried. A reader
 * builds it, and the shared emitter (`emit.ts`) writes Koma from it; no reader writes Koma itself.
 * Like Pandoc's AST, it is one shape for every format, so a reader and the emitter evolve apart.
 */

/** A run of text with the marks Koma can write for it; the text itself is never Koma syntax. */
export interface ImportedRun {
  readonly text: string
  readonly bold?: boolean
  readonly italic?: boolean
  readonly underline?: boolean
  readonly strike?: boolean
  /** Inline code: written between backticks, its text kept as it is. */
  readonly code?: boolean
  /** Inline TeX: written between `$`, its text kept as it is. */
  readonly math?: boolean
  /** A link destination. */
  readonly link?: string
}

/** Text as runs; a `\n` in a run is a line break inside the same paragraph. */
export type ImportedText = readonly ImportedRun[]

export interface ImportedListItem {
  readonly text: ImportedText
  /** A list nested under this item. */
  readonly children?: ImportedList
}

export interface ImportedList {
  readonly kind: 'list'
  readonly ordered: boolean
  readonly items: readonly ImportedListItem[]
}

/** A position and size on the page, each a percentage of the page's width (x, w) or height (y, h). */
export interface ImportedFrame {
  readonly x: number
  readonly y: number
  readonly w?: number
  readonly h?: number
}

export type ImportedElement =
  | { readonly kind: 'heading'; readonly level: 1 | 2 | 3 | 4 | 5 | 6; readonly text: ImportedText }
  | { readonly kind: 'paragraph'; readonly text: ImportedText }
  | ImportedList
  | { readonly kind: 'code'; readonly code: string; readonly language?: string }
  /** Display math in TeX. */
  | { readonly kind: 'math'; readonly tex: string }
  | {
      readonly kind: 'table'
      readonly header: readonly ImportedText[]
      readonly rows: readonly (readonly ImportedText[])[]
    }
  /**
   * A picture whose bytes are `ImportedDeck.assets` entry `asset`; for a PDF asset, the 1-based
   * `page` it shows (IO-019).
   */
  | { readonly kind: 'image'; readonly asset: string; readonly alt: string; readonly page?: number }
  /** A box placed freely on the page, holding its own elements. */
  | {
      readonly kind: 'box'
      readonly frame: ImportedFrame
      readonly elements: readonly ImportedElement[]
    }
  /** Areas side by side across the page or the frame holding them, each its own elements. */
  | { readonly kind: 'columns'; readonly columns: readonly ImportedColumn[] }
  /**
   * Koma source a text-to-text reader already wrote, emitted as it is (Pandoc's raw block).
   * The Markdown reader translates its file in place this way, so its output stays exact.
   */
  | { readonly kind: 'koma'; readonly source: string }

/** One of a run of columns; `weight` shares the width in proportion, 1 when left out. */
export interface ImportedColumn {
  readonly weight?: number
  readonly elements: readonly ImportedElement[]
}

/** Elements a reader puts in a frame of the page's layout by name (`title`, `subtitle`, `main`). */
export interface ImportedSlot {
  readonly name: string
  readonly elements: readonly ImportedElement[]
}

/** What a placeholder of the input's own layout is for, as a presentation reader saw it. */
export type ImportedPlaceholderRole = 'title' | 'subtitle' | 'body' | 'picture'

/**
 * A run of a page's `elements` that came from one placeholder of the input's layout: what slot
 * inference (IO-021) reads to choose a Koma layout. The elements themselves stay where they are.
 */
export interface ImportedPlaceholder {
  readonly role: ImportedPlaceholderRole
  /** The index of its first element in the page's `elements`. */
  readonly start: number
  /** How many elements it holds, one at least. */
  readonly count: number
  /** Where the input places it, when the file says. */
  readonly frame?: ImportedFrame
}

export interface ImportedSlide {
  /** The page layout the input names (`cover`, `section`); none keeps the default. */
  readonly layout?: string
  /** The frames the input fills, in order; what is left flows on the page. */
  readonly slots?: readonly ImportedSlot[]
  readonly elements: readonly ImportedElement[]
  /** The placeholders the elements came from, in the order of `elements`; none for free pages. */
  readonly placeholders?: readonly ImportedPlaceholder[]
  /** The kind of the input's own slide layout, as the file names it (PowerPoint's `twoObj`). */
  readonly sourceLayout?: string
  /** Presenter notes as plain text; blank lines separate paragraphs. */
  readonly notes?: string
}

export interface ImportedMetadata {
  readonly title?: string
  readonly author?: string
  /** The page's proportions, such as 16 by 9; the emitter writes the matching `size`. */
  readonly aspectRatio?: { readonly width: number; readonly height: number }
}

/** A binary file a reader took out of its input, such as a picture. */
export interface ImportedAsset {
  /** What image elements name; unique within a deck. */
  readonly id: string
  /** The file name to keep, as far as it is safe; the emitter makes it unique under `assets/`. */
  readonly name: string
  readonly bytes: Uint8Array
  readonly mediaType?: string
}

export type ImportWarningKind =
  /** An element, style or effect with no Koma equivalent, left out or simplified. */
  | 'unsupported'
  /** A picture the input only links to; its path is kept, the file is not carried. */
  | 'linked-image'
  /** Something the reader could not read, such as a damaged part. */
  | 'unreadable'
  /** A document property with no Koma setting. */
  | 'metadata'
  /** A page whose placeholders form no Koma layout with confidence; its content stays in the flow. */
  | 'layout'

/** What could not be represented (IO-012). */
export interface ImportWarning {
  readonly kind: ImportWarningKind
  /** The 1-based page it concerns; absent for the whole document. */
  readonly page?: number
  /**
   * What it is, for a reader of the list to word it in its own language: one of the bundled
   * importers' codes (`IMPORT_WARNINGS` in `warnings.ts`, IO-023). An importer from elsewhere
   * may give none, and its warning is shown by its summary.
   */
  readonly code?: string
  /** The values its summary names, by the `{name}` the code's wording uses. */
  readonly params?: Readonly<Record<string, string | number>>
  /** In English, as `koma import` prints it. */
  readonly summary: string
}

export interface ImportedDeck {
  /** The importer that read it and, where it has several, the variant it read (`gfm`). */
  readonly format: { readonly id: string; readonly variant?: string }
  readonly metadata: ImportedMetadata
  readonly slides: readonly ImportedSlide[]
  readonly assets: readonly ImportedAsset[]
  readonly warnings: readonly ImportWarning[]
}

export type ImportFailureReason =
  /** No importer takes this input. */
  | 'unsupported-format'
  /** The input names an option, such as a variant, its importer does not have. */
  | 'bad-option'
  /** The input is not what its name says, or cannot be decoded. */
  | 'unreadable'
  /** Typography or structure that would be lost without notice. */
  | 'unsupported-typography'
  /** An archive whose paths or sizes are unsafe (IO-011). */
  | 'unsafe-archive'

/** A refusal to import, with the reason a caller can act on. */
export class ImportError extends Error {
  readonly reason: ImportFailureReason
  /** The variant the file was read as, when the refusal came from reading it (`gfm`). */
  readonly variant?: string
  constructor(reason: ImportFailureReason, message: string, variant?: string) {
    super(message)
    this.name = 'ImportError'
    this.reason = reason
    if (variant !== undefined) this.variant = variant
  }
}
