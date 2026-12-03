/**
 * The shapes of the deck as the rest of Koma sees it, apart from how a deck is read, so a reader
 * can build one without the rest of Koma (ADR-0014).
 *
 * Positions inside a slide's content are relative to the slide, so the content of a slide whose
 * text did not change can be reused as is when slides before it grow or shrink (RND-014). Add
 * `slide.from` to get a position in the deck.
 */

import type { Finding } from '../lang/core'
import type { PageTransition, StepEffect } from '../lang/semantics/elements/motion'
import type { PlacedMemo } from '../lang/semantics/pages/kept-blocks'
import type { Node } from '../lang/tree'
import type { BoxAttributes } from './box'
import type { DocumentSettings } from './frontmatter'
import type { PageSize } from './page'
import type { BuiltInTheme } from './themes/theme'
import type { SlideValues } from './values'

export interface Range {
  from: number
  to: number
}

/** A top-level block, named after its syntax node (`Paragraph`, `ATXHeading1`, `MathBlock`...). */
export interface Block extends Range {
  type: string
  /** The block in the slide's core tree, for whoever renders or edits it (ADR-0014). */
  node: Node
}

export interface Box extends Range, BoxAttributes {
  /** The box as a koma of the slide's core tree; `at.head` is where its `{…}` is or would go. */
  node: Node
  /** Where its attributes are written: the `{…}` of its opening line, when it has one. */
  head?: Range
  /** The Markdown between the opening and closing lines. */
  body: Range
  blocks: Block[]
  /**
   * For a box read from Koma text: the slot it fills, its role, and how it is written, so edits
   * rewrite its tag and nothing else (LANG-008, LANG-014).
   */
  koma?: { tag: string; slot?: string; role?: string; form: 'one' | 'open' }
}

export interface Note extends Range {
  body: Range
}

/**
 * A memo on the page (LANG-048): a note to the author, drawn only by the editor's canvas, never
 * presented or exported.
 */
export type Memo = PlacedMemo

export interface SlideContent {
  text: string
  /** The slide as a page of the core tree, read once with the slide (ADR-0014, RND-014). */
  root: Node
  flow: Block[]
  boxes: Box[]
  notes: Note[]
  /** Memos, in the order written, when the page has any (LANG-048); only the canvas draws them. */
  memos?: Memo[]
}

export interface Slide extends Range {
  /** The complete authored page, including its opening boundary and settings (SRC-016). */
  source?: Range
  /** Raw document/page CSS, kept separate from content and applied in that source order. */
  css?: {
    document: string
    page: string
    keyframesAllowed?: boolean
    /** The document's CSS is a theme document's own, drawn in the theme layer (THM-021). */
    themeLayer?: boolean
  }
  content: SlideContent
  /** The slide's own frontmatter, such as `layout`, if it has one (FMT-004). */
  frontmatter?: DocumentSettings
  /** What the slide shows besides its content, such as its page number (LYT-013). */
  values?: SlideValues
  /** Left out of presenting and exporting, kept in the deck (SLD-008). */
  skip?: boolean
  /** The page's planned time in seconds, from its `duration:` (LANG-029); none when not planned. */
  time?: number
  /** Effective motion settings for slides, inherited from document settings when absent. */
  transition?: PageTransition
  stepEffect?: StepEffect
  /** Where its settings start, before its text, when it has any (SRC-016). */
  settingsFrom?: number
  /** For a page of Koma text: its layout, which places its slots (LANG-010). */
  pageLayout?: string
  /** Resolved Koma layout fields, supplied explicitly to the language resolver. */
  readonly komaSlots?: readonly string[]
  /** The language its text is in, from the deck's `lang` setting (LANG-002, ADR-0015). */
  lang?: string
  /**
   * Neither the page nor the deck writes `lang`: the page reads as Japanese, but its titles keep
   * the leading of a deck in no language (THM-017).
   */
  langDefault?: true
  /**
   * What its theme draws behind every page of its layout (THM-016): the layout's decorations as a
   * page of their own, whose ranges are in the theme's text, not the deck's. Nothing selects them.
   */
  decorations?: SlideContent
}

export interface Document {
  /** What reading Koma text found, for the deck's list of problems (ADR-0015). */
  findings: Finding[]
  frontmatter: DocumentSettings
  /** The size of every page; boxes are placed in its logical pixels. */
  page: PageSize
  /** The theme every slide is drawn with (THM-003). */
  theme: BuiltInTheme
  /** The installed theme’s display name, when supplied by its source. */
  themeTitle?: string
  /** The folder of the deck's own theme, by its path next to the deck, when it names one. */
  themeFolder?: string
  slides: Slide[]
  /** The talk's planned whole in seconds, from `total-duration:` (LANG-029); none when not given. */
  timeTotal?: number
}
