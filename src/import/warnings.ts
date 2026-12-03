/**
 * Every warning the bundled importers and the emitter give (IO-023): one table of codes, each
 * with its kind and the English summary `koma import` prints. A summary's `{name}` is a value the
 * warning carries in `params`, so KomaDocs can word the same warning in the reader's language
 * from its code; a code KomaDocs has no words for shows its summary.
 */
import type { ImportWarning, ImportWarningKind } from './ir'

const unsupported = <const S extends string>(summary: S) =>
  ({ kind: 'unsupported', summary }) as const
const linked = <const S extends string>(summary: S) => ({ kind: 'linked-image', summary }) as const
const unreadable = <const S extends string>(summary: S) =>
  ({ kind: 'unreadable', summary }) as const
const metadata = <const S extends string>(summary: S) => ({ kind: 'metadata', summary }) as const
const layout = <const S extends string>(summary: S) => ({ kind: 'layout', summary }) as const

const UNCLEAR = "The page's layout is not clear"
const FLOWS = "its content stays in the page's flow"

export const IMPORT_WARNINGS = {
  // The emitter and the shared reading of every format (IO-012, IO-020).
  'asset-missing': unreadable('A picture names the asset {asset}, which the import does not carry'),
  'page-size': metadata('The page proportions {width}:{height} are not a size'),
  'unescapable-lines': unsupported(
    '{count} line(s) start like an ordered list, a definition, a memo or notes; Koma cannot escape that without showing a backslash',
  ),
  'empty-first-page': unsupported('The empty first page is left out'),
  'more-warnings': unsupported('{count} more warning(s)'),
  'page-unreadable': unreadable('The page cannot be read: {reason}'),
  'picture-linked': linked(
    'The picture {path} is linked, not carried; keep it beside the document',
  ),
  'picture-outside': unsupported(
    "The picture {path} is left out: a picture must be a relative path inside the document's folder",
  ),
  'picture-data': unsupported('A picture written into the page as data is left out'),
  'link-not-carried': unsupported('The link {target} is not carried; its text is kept'),
  'scripts-and-styles': unsupported('Scripts and styles are not run or carried'),

  // Slot inference (IO-021): why a page's layout is not clear.
  'layout-unplaced-areas': layout(
    `${UNCLEAR} ({count} body areas whose places the file does not give); ${FLOWS}`,
  ),
  'layout-tangled-areas': layout(
    `${UNCLEAR} ({count} body areas that overlap or do not stand in columns); ${FLOWS}`,
  ),
  'layout-repeated-headings': layout(
    `${UNCLEAR} (several title or subtitle placeholders); ${FLOWS}`,
  ),
  'layout-no-placeholders': layout(`${UNCLEAR} (no placeholders); ${FLOWS}`),

  // PowerPoint and OpenDocument (IO-013, IO-014).
  'picture-missing': unreadable('The picture {name} is missing from the file'),
  'picture-type': unsupported('A .{extension} picture is left out'),
  'picture-linked-left-out': linked('The picture {path} is linked, not carried'),
  'properties-unreadable': metadata('The document properties cannot be read'),
  'link-not-web': unsupported('A link that is not to the web or mail is left out'),
  'shape-effects': unsupported('Shape effects (shadow, glow, 3-D) are left out'),
  'shapes-without-text': unsupported('Drawn shapes without text are left out'),
  media: unsupported('Video and audio are left out'),
  charts: unsupported('Charts are left out; their data is not carried'),
  smartart: unsupported('SmartArt diagrams are left out'),
  'embedded-objects': unsupported('Embedded objects are left out'),
  'embedded-object': unsupported('An embedded object is left out'),
  'charts-and-objects': unsupported('Charts and embedded objects are left out'),
  connectors: unsupported('Connector lines are left out'),
  ink: unsupported('Ink drawings are left out'),
  animations: unsupported('Animations are left out'),
  transition: unsupported('The slide transition is left out'),

  // Markdown and the slide tools written in it (IO-016).
  'tool-settings-unreadable': unreadable('The {tool} settings could not be read and are left out'),
  'tool-setting': metadata('The {tool} setting {names} is not carried'),
  'tool-settings': metadata('These {tool} settings {names} are not carried'),
  'tool-page-setting': metadata('The {tool} page setting {names} is not carried'),
  'tool-page-settings': metadata('These {tool} page settings {names} are not carried'),
  'code-cell': unsupported('The {language} cell is kept as code; it is not run'),
  'code-attributes': unsupported('The code attributes {attributes} are not carried'),
  'code-option': unsupported('The code option {option} is not carried'),
  'code-steps': unsupported('Code highlights shown step by step are left out'),
  'picture-size': unsupported('The picture size {size} is not carried'),
  'picture-filter': unsupported('The picture filter {filter} is not carried'),
  'picture-background': unsupported('A background picture is drawn as an ordinary picture'),
  'picture-attribute': unsupported('The picture attribute {attribute} is not carried'),
  'picture-class': unsupported('The picture class .{name} is not carried'),
  'inline-picture-size': unsupported(
    'The size of the picture {path} in a line of text is not carried',
  ),
  'html-element-text': unsupported('The HTML element <{name}> is left out; its text is kept'),
  'vue-component': unsupported('The Vue component <{name}> is left out; its text is kept'),
  'custom-css': unsupported('Custom CSS is left out'),
  script: unsupported('A script is left out'),
  'marp-paginate': unsupported('Page numbers follow the Koma theme; paginate is not carried'),
  'marp-theme': metadata('The Marp theme is not carried'),
  'marp-directive': unsupported('The Marp directive {name} is not carried'),
  'marp-fitted-heading': unsupported('A heading fitted to the page width keeps its size'),
  'marp-size': metadata('The Marp size {size} is not carried'),
  'marp-class': unsupported('The Marp class {name} is not carried'),
  'slidev-slot': unsupported('The Slidev slot ::{name}:: flows on the page'),
  'slidev-look': metadata('The Slidev {looks} is not carried; the Koma theme decides the look'),
  'slidev-looks': metadata('The Slidev {looks} are not carried; the Koma theme decides the look'),
  'slidev-layout': unsupported('The Slidev layout {layout} is drawn as an ordinary page'),
  'quarto-steps': unsupported('Steps (.incremental, .fragment) are shown all at once'),
  'quarto-block': unsupported('The Quarto block .{name} is drawn as its content'),
  'quarto-between-columns': unsupported('Text between columns is left out'),
  'heading-attributes': unsupported('The heading attributes {attributes} are not carried'),

  // Reveal.js and remark.js (IO-018).
  'html-elements-text': unsupported('HTML elements are left out; their text is kept'),
  'html-element': unsupported('The <{name}> element is left out'),
  'javascript-link': unsupported('A javascript: link is left out; its text is kept'),
  fragments: unsupported('Fragments are flattened: every step shows at once'),
  'highlighted-lines': unsupported('Highlighted lines and their steps are not carried'),
  quotation: unsupported('A quotation is kept as its paragraphs'),
  'html-list-item-picture': unsupported('A picture inside a list item is left out'),
  'reveal-markdown-file': unsupported('The Markdown file {file} is not followed'),
  'reveal-separator': unsupported('The separator {separator} is not read; the section is one page'),
  'reveal-background': unsupported('The page background is not carried'),
  'reveal-transitions': unsupported('Transitions and animations are not carried'),
  'remark-class-styling': unsupported(
    "remark's .class[…] styling is not carried; its text is kept",
  ),
  'remark-left-out-slide': unsupported('A layout or excluded slide is left out'),
  'remark-class': unsupported('The class {name} is not carried'),
  'remark-setting': unsupported('The slide setting {name} is not carried'),
  'remark-steps': unsupported('Steps (--) are flattened: every step shows at once'),

  // LaTeX Beamer (IO-017).
  'beamer-theme': metadata('The Beamer theme is not carried; the page uses a Koma theme'),
  'beamer-institute': metadata('The institute is not carried'),
  'beamer-frame-breaks': unsupported('Frame breaks are not carried; the frame is one page'),
  'beamer-overlays': unsupported('Overlays and pauses are flattened: every step shows at once'),
  'tex-not-carried': unsupported('\\{command} is not carried'),
  'tex-not-run': unsupported('\\{command} is not run or followed'),
  'tex-command': unsupported('The command \\{command} is not carried'),
  'tex-command-text': unsupported('The command \\{command} is not expanded; its text is kept'),
  'tex-environment': unsupported('The {name} environment is left out'),
  'tex-environment-content': unsupported(
    'The {name} environment is not carried; its content is kept',
  ),
  'tex-block-box': unsupported('The box of a {name} is left to the theme; its title is a heading'),
  'tex-list-item-content': unsupported('A {element} inside a list item is left out'),
  'tex-column-width': unsupported('The column width {width} is shared equally'),
  'tex-alignment-mark': unsupported('An alignment mark (&) outside a table is shown as a space'),
  'tex-text-colours': unsupported('Text colours are left to the theme'),
  'tex-multicolumn': unsupported('A cell spanning several columns is one cell'),
} as const satisfies Record<string, { kind: ImportWarningKind; summary: string }>

export type ImportWarningCode = keyof typeof IMPORT_WARNINGS

/** The `{name}`s of a summary. */
type Placeholders<S extends string> = S extends `${string}{${infer Name}}${infer Rest}`
  ? Name | Placeholders<Rest>
  : never

type Names<C extends ImportWarningCode> = Placeholders<(typeof IMPORT_WARNINGS)[C]['summary']>

type ImportWarningParams<C extends ImportWarningCode> = {
  readonly [Name in Names<C>]: string | number
}

/** A code's values, which it takes only when its summary names some. */
export type ImportWarningParamsArg<C extends ImportWarningCode> = [Names<C>] extends [never]
  ? []
  : [params: ImportWarningParams<C>]

/** A code's values, if it takes any, then the page it concerns, if one. */
export type ImportWarningArgs<C extends ImportWarningCode> = [
  ...ImportWarningParamsArg<C>,
  page?: number | undefined,
]

/** The `{name}`s a summary or a translation of it fills in, in order. */
export function placeholders(text: string): string[] {
  return [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1] ?? '')
}

/** A warning by its code, with its kind and its summary filled in. */
export function importWarning<C extends ImportWarningCode>(
  code: C,
  ...args: ImportWarningArgs<C>
): ImportWarning {
  const { kind, summary } = IMPORT_WARNINGS[code]
  const named = placeholders(summary).length > 0
  const params = named ? (args[0] as Readonly<Record<string, string | number>>) : undefined
  const page = (named ? args[1] : args[0]) as number | undefined
  const filled = summary.replace(/\{(\w+)\}/g, (marker, name: string) =>
    params && Object.hasOwn(params, name) ? String(params[name]) : marker,
  )
  return {
    kind,
    code,
    ...(params ? { params } : {}),
    ...(page === undefined ? {} : { page }),
    summary: filled,
  }
}
