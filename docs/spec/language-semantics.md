# LANG: Koma language semantics and diagnostics

These rules define where elements parsed by the [grammar](language.md) are placed, their sizes, and the diagnostics they can produce (ADR-0014). [Layouts](layouts.md#koma-document-layouts) gives numeric defaults. KomaDocs' source pane specification gives editing behaviour.

## Placement and dimensions

- **LANG-008 (agreed)** Placement is where on the page an element is drawn: in a slot, at a free position, or in the flow.

  **How to write**

  A slot element (such as `[title: …]`) goes to its place in the layout. An element with `x` or `y` goes to that position in its parent. Any other element, and text written directly on a page, joins the flow where it stands.

  **Details**

  - Slots: the position the layout decides (LANG-010). Writing `x y w h` overrides it with those values.
  - An element with `x` or `y`: a free position in its parent.
  - Neither: the element joins the flow where it stands. With only `w` or `h`, that is its size in the flow.
  - **The flow directly on a page**: an element placed directly on a page without `x` or `y` (`[col:]`, `[row:]`, `[figure:]`, `[box:]` and so on) has the page (`page`) as its parent and flows in the page's area. `page` is a stand-in parent never written in the source. On every layout, the page's area is its body band: inside the page's padding (`padding`), below its header band and above its footer band (THM-023, THM-024), unaffected by frames such as the body frame. The padding is set by the CSS `page { padding: … }`, and per layout by `@layout content { page { padding-top: … } }` (LANG-026). Sides not written use the page kind's `--koma-padding-block` (top) and `--koma-padding-inline` (left and right); a bottom not written is the page number's margin, and the footer band keeps the rest of the kind's `--koma-padding-block`, so the area ends where it did while the footer is short. `%` is of the page's height for top and bottom, and of its width for left and right. When the page has a footer or footnotes, the area ends above them, at the footer band's top (LANG-024). `[col:]` and `[row:]` split this area (LANG-023). It is not an implicit body, and the theme's `main` rules do not apply. `x` and `y` are positions on the whole page (a full-bleed image can be placed too).
  - **Overlap with frames**: only when the page's area overlaps the rectangle of a frame tag written on that page (`title`, `main` and so on) is it drawn as it is, with `flow-over-slots` (warning) reported for each flowing element, advising to write it inside `[main:]` to put it in the body frame. The overlap is decided from the page's padding and the frames' rectangles, the same way in `koma check` and the app. Only sharing area overlaps; touching edges do not. When the padding starts below the headings, a page of headings alone is not reported. `[main:]` and bare text on the same page are reported, since the body frame overlaps the area. Elements with `x` or `y` are not reported.
  - **Unquoted text**: text directly on a page that is in no element is read as a `[box:]` with no placement written (an element in the flow directly on the page). It is a box written without brackets or `[box:]`: its drawing and export (HTML, PDF, PowerPoint) are the same as for `[box: …]` holding the same text. It is not an implicit body, and the theme's `main` rules do not apply.
    - A `box` with no style has no border or background; it is just a rectangular area. Reading bare text as a box does not draw a frame around it.
    - Runs: text continuing between elements is one box. Paragraphs separated by blank lines, and comments (`;`) between them, go in the same box. An element between them (including a freely placed box) splits the box there, and the parts join the flow in the order written. A line of only spaces draws nothing.
    - Decided by syntax alone: document and page settings (including the document's CSS, `css:`), reserved `:::` blocks, comments, notes, code and math fences, and text inside elements keep their own meaning. A footnote definition `[^id]: …` becomes a footnote of the page, and a run of only footnote definitions makes no box.
    - Lines starting with `[` in column 0: lines LANG-006 reads as text (`[1] Smith 2020.`, `[NOTE] check this`, `[docs](url)`, `[[wiki]]`, `[0, 1)` and the like) go into the box as ordinary text. Half-made element lines — those reported as `missing-colon` (`[title Koma]`, `[box x=10%]`, a block whose opening line has no `:`) and as `unclosed-element` (a half-typed `[ti`, or `[main` before its `]` is written) — are not put in a box and not drawn, and the diagnostic is given. Lines directly on the page after an element without a close are its content (its `]` is still missing), and no box is made up to the end of the page. This is a syntax rule by a line's first character, so that half-typed source does not make the drawing flicker.
    - Reports: like other flowing elements, `flow-over-slots` is reported only when the page's area overlaps a frame written on that page.
  - Document and page settings, comments and notes are not text for display. The content and placement rules of explicit elements such as body are kept.

  - GUI: The synthetic `page` parent has no frame and cannot be selected or edited. With no selection, the page controls remain visible. A bare-text box behaves like an equivalent `[box: …]`. KomaDocs' source pane specification covers selection, editing, movement, deletion, and the Text Box toolbar action.
  - Test: Unit tests cover each placement mode, top-level columns on a blank page, the page area and `@layout` page padding, `flow-over-slots` on intersecting authored rectangles, its absence on positioned elements, columns within `[main:]`, bare-text runs and paragraphs, protected regions, bracket-prefixed lines, and rendering and export equality with an explicit box. E2E checks that built-in themes keep bare text and columns below the title, blank-page columns respect padding, and a user can type bare text and move its resulting `[box x y]`.

  Principle: The authored layout and coordinates make the difference between slots, positioning, and flow visible.

- **LANG-009 (agreed)** An element's outer rectangle comes from the position and size written in the document, or else from the layout's default, and its content flows inside it.

  **How to write**

  To decide position and size, write `x`, `y`, `w`, `h` on the element.

  **Details**

  - A theme document may define a layout's default rectangles, but never overrides positions and sizes written in the document. When the content does not fit, the text is shrunk (RND's fit) or the overflow is reported.
  - Shrinking (LYT-017 seen from the language): on a slide, an element that does not fit first narrows its stretchable gaps together and continuously: the space between items and paragraphs (lists, tables of contents, definition lists) from the theme's wide value (`--koma-item-gap`) to its narrow value (`--koma-item-gap-min`), and the block gap around display blocks towards 0.35em (LANG-017). A document's or a poster's gaps are its kind's and never narrow (PAGE-004). If it still does not fit, or on a document or a poster, all its text sizes (body, headings, lead, code, captions, footnotes) are reduced together by the same ratio, the largest ratio that fits, down to half. The rectangle's position and size do not change. A page's subtitle (`subtitle`) and label (`label`) are never shrunk: they keep their size, and overflow is reported when they do not fit (LANG-010). Shrinking is decided for each slot and each element placed on the page; a size written in the document is used as it is when nothing overflows. A shrunk element is reported by `koma check --layout` as `text-shrunk`, with how many px of width or height would fit it at its own size (CLI-008).
  - Overflow: an element's content sticking out below or beside its rectangle, or a placement outside the page. Glyphs drawn slightly beyond their line's height (as Japanese faces do) are not overflow. A figure with only a width written is as high as its picture and caption, so the element holding it, not the figure, takes the overflow. When it does not fit even at half size, `koma check --layout` and `koma export` report the overflow.

  - Test: Unit tests verify the default theme rectangle and precedence of explicit coordinates.

  Principle: Rendering and export handle text overflow in the same way.

- **LANG-023 (agreed)** Columns and rows are elements that split their parent's area across or down.

  **How to write**

  Write `[col:]` as many times as the columns you want across, and `[row:]` as many times as the rows down. To change the ratio, write `weight` (`[col weight=2: left]` and `[col: right]` give 2:1).

  **Details**

  - The area split is in the parent: inside `[main:]` the body frame, inside a positioned `[box:]` that box, directly on a page the page's area (inside its padding, LANG-008).
  - In one parent, a run of `[col:]` with no text or other element between them is one split across, and a run of `[row:]` one split down. Unquoted text directly on a page is a `[box:]` (LANG-008), so between splits it separates the runs like an explicit `[box:]`, and flows outside the splits at its natural height. Half-made element lines (`missing-colon`, `unclosed-element`) and the unclosed content after them are not drawn and make no box. Source order is never changed. A single `[col:]` is a split too (one area filling the parent). `[row:]` may go inside `[col:]`, and `[col:]` inside `[row:]`.
  - Size: `weight` is a positive finite number (unitless, 1 by default). What is left of the split's axis after the gaps is shared in the ratio of the siblings' `weight` (`2` and `1`, like `0.2` and `0.1`, are 2:1, and both use all that is left). The ratio does not change when content overflows (overflow is reported). Zero, negative and non-numeric values are reported as `bad-weight`. Only the editing view draws them as 1; `koma check` and `koma export` do not pass, and no file is written.
  - Height of a split in the flow: a split across (a run of `[col:]`) is as high as its tallest column's content, and does not stretch to the frame's bottom. But inside an element whose file writes a height (`h`), inside an area of a split down that shares height, and in the flow directly on a page (when the split across is that flow's only item), the split across fills what is left of that height (LANG-033; a split with a column holding only one picture does not fill in a row's area or directly on a page, since the picture keeps its aspect ratio) (overflow is reported if it does not fit). The columns side by side all take that height. Following elements come right below. Freely placed children do not count towards the content's height. When the content does not fit its parent, text shrinks or overflow is reported (LANG-009), and columns do not shrink — except that a run with a column holding only one figure or picture shrinks to the height that fits its parent, the figure shrinking with its column.
  - Column content: a column lays out its content from the top. When a column holds exactly one box with a visible ground, line or shadow (a style class, or a fill, line or shadow in `style`, or a callout) and nothing else, that box stretches to the column's height (content from the top; a callout remains top-aligned unless its own `style` explicitly sets `align-content`, LANG-028). With several boxes, or text or figures beside the box, nothing stretches. When the column itself has a ground or line, that surface fills the column's height. When a column holds only one figure (`[figure:]`) with no width written and no height or a `%` height, or one picture-only paragraph (the column's height comes from its content, so a `%` height has no effect), the figure is drawn at the column's full width, fitted to the height if that is short (keeping its aspect ratio). A figure beside other things is drawn at its own size.
  - Gaps: the gap between a split's areas is `gap` in the `style` of the element holding the split (`style="gap: 24px"`). It is a look, so it is not written as an attribute (LANG-004). Two values are the row gap, then the column gap. Without it, the theme's default (`--koma-gap`). The gaps of that element's flow do not change. In an element without a split, `gap` is the gap of its direct flow (LANG-033).
  - Dividing lines: when any `[col:]` of a run has the class `ruled`, a vertical line is drawn between each pair of adjacent columns; in a run of `[row:]`, horizontal lines. The line has the theme's line colour (`--koma-line`, or else the text colour mixed lightly into the ground), is 2px wide, sits in the middle of the gap (half the gap on each side), and is as long as the split (for a split across, the height decided by the height rules above). PowerPoint draws a line at the same place, in the same colour and width.
  - Vertical alignment: `[col:]` and `[main:]` put what they hold at the top, middle or bottom of their frame with `align-content` in `style` (`start`, `center`, `end`; the same with `safe`). Without it, from the top. Column height follows the height rules above (columns side by side take the tallest one's height), so in two columns of a figure and text, `center` on the text column puts the text at the middle of the figure's height. The theme's and document's CSS can set a default per layout, as `@layout content { main { align-content: center; } }` (no new notation is added). When a frame holds a split, or only one stretched box or figure (a vertical flex), the same value works the same way (marked with `data-align` after drawing). In an aligned frame, the space below the last paragraph or element is 0, so the visible content sits at the middle or bottom. The single HTML file is written with the same positions.
  - The first heading in a column has no space above it. The space between a heading and its text stays the theme's heading gap.
  - Height of a split down: inside a parent of set height (the body, an element with `h`, an area of a split down that shares height), when a split down (a run of `[row:]`) is the only thing in that parent's flow, the rows share the parent's height in the ratio of `weight`. A split down beside other things has its content's height, like a split across. A split down in a parent whose height is not set is reported as `split-unresolved`: the editing view draws its content flowing down as it is, and `koma check` and `koma export` do not pass.
  - Flow gap (the theme's `--koma-flow-gap`, `1em` by default): in the body frame, inside elements, in columns and in the flow directly on a page, when either of two things following each other down is an element (a box, callout, figure, table, a run of `[col:]` or `[row:]`, a `[group:]`) or a Markdown table, the gap between them is this one value. It is never less than an element's inner padding (`--koma-style-pad-block`). With `gap` written in the `style` of an element without a split, the gap of its direct flow is that value, and the inner padding is not a minimum (LANG-033). Gaps between paragraphs, headings and lists stay the theme's text spacing.
  - Freely placed elements (`x` or `y`) do not join a split. A `[col:]` or `[row:]` with `x` or `y` is a free element, not an area. Even inside a split, it is placed in the parent's content rectangle (LANG-004).
  - Examples: `[col weight=2: left]` / `[col: right]` is two columns, 2:1. `[col:` / `[row: top]` / `[row: bottom]` / `]` / `[col: right]` is two columns, the left one split into top and bottom (a `[col:` whose content runs over several lines closes with a `]` at the end).
  - Figures side by side: when each `[col:]` of a run across holds exactly one `[figure:]`, their picture areas line up. The area's height is that of the tallest picture with each figure fitted to its column's width, but no more than what the column leaves above its longest caption. Pictures sit at the bottom of the area keeping their aspect ratio, and captions start below it, so their first lines line up across. A caption (the content of `[figure …:`) may have several lines and inline notation; its alignment follows the box's `text-align`. If any figure has `align-content` written, that run is not aligned (it is placed as LANG-004 says). PDF, HTML and PowerPoint are as drawn. There is no way to line up figures in a `[row:]` without wrapping each in a `[col:]`.

  - GUI: Toggling column rules writes `ruled` on the first column of a run and removes it from later columns. Selecting a column or body frame shows top, centre, and bottom alignment in the Properties panel (FP-004). Address an element inside a split by `#id` or by its page, name and ordinal in a checked revision (LANG-016, ADR-0020). The ordinal is valid only for that revision.
  - PowerPoint: Text-only columns and body frames become text boxes with the corresponding centre or bottom alignment. Columns containing figures or tables retain their drawn placement.
  - Test: Unit tests cover grouping, ratios and gaps, mixed text, nesting, weight and split diagnostics, the conditions for sharing a parent, `ruled` reading and writing, and `align-content`. E2E covers vertical alignment, document CSS defaults, Properties panel writes and a single-step Undo, HTML and PowerPoint output, exact drawn ratios under overflow, consistent flow gaps across four themes, equal columns without stretching to the frame bottom, immediate continuation below columns, rules centred in the gap and spanning the split in four themes, row rules, zero gap above the first column heading, and PowerPoint rule position.
  - Principle: Use one column rule for every content count and kind (LANG-039). The source determines behaviour.

- **LANG-039 (agreed)** A column is one vertical flex that lays out what it holds from the top, the same whatever it holds.

  **How to write**

  What a column holds goes from the top in the order written. To make something as tall as its column, write it in its `style`: `[box .tint style="flex: 1": …]`.

  **Details**

  - A column's height is LANG-023's: in a parent with a height of its own, columns fill what is left; elsewhere they are as tall as the tallest column's content. What a column holds never changes this.
  - A column is a CSS vertical flex. It stretches and shrinks nothing itself; `flex: 1` fills the rest of the column, and `height: 100%` works as in CSS, where the column's height is set.
  - A figure or a paragraph of pictures with no size fits the rest of a column with a set height (LANG-004), and otherwise keeps its own size, up to the column's width. Figures side by side are not lined up by a rule of their own.

  - PowerPoint: Preserve the drawn position and size.
  - Test: Unit tests verify content-independent column behaviour. E2E covers a `flex: 1` box reaching column height, a default box retaining intrinsic height, an image-only column sharing the remaining height of a row region, and figures retaining their own dimensions in PowerPoint.
  - Principle: Use vertical flex and the figure sizing rule in LANG-004 for all column contents, including one item, only an image, or only a figure.

## Footnotes

- **LANG-024 (agreed)** A footnote is a mark in the text whose note is gathered at the bottom of the page. References and side notes alike are written as footnotes.

  **How to write**

  Write a mark `[^label]` in the text, and its footnote from the start of a line as `[^label]: text` (as in Markdown). Written inside any element, it is a footnote of the page.

  **Details**

  - References are written only with footnotes. Bibliography and side notes alike are footnotes, gathered into the references at the bottom of the page. There is no other way to write them and no other slot. In the body or the subtitle, the mark sits where it is written.
  - `[^label]` in text is a footnote mark. `[^label]: text` from the start of a line is that mark's footnote (one line).
  - A page's footnotes are its references (`references`), drawn gathered in the page's footer band in the order their definitions are written, under the page's `[footer:]` when it has one (THM-024). Their position, width and alignment with the page number follow the [layout](layouts.md#footnote-and-page-number-placement). As the band grows with them, the body above it shrinks, so body text placed by the layout ends above them (body text with a position of its own stays as it is). The theme decides only the look (LANG-009).
  - A mark with no footnote is drawn as written, `[^label]` (as in LYT-012). The same mark's footnote written twice is reported as `duplicate-footnote` (warning), and both are kept.
  - Notes (`"""` blocks, LANG-004) are not footnotes. Footnotes inside notes are not gathered.
  - A link in a footnote is drawn, in every theme, in the footnote text's colour without underline, and works as a link (clickable on screen, a link in PDF and HTML). PowerPoint too uses the footnote text's colour without underline (the look of links in the body is unchanged).

  - GUI: In the VS Code preview, a click opens `http`, `https`, or `mailto` through VS Code. A link such as `#3` or `#name` navigates by page number or ID. Other links stay inactive. Hover shows the hand cursor and destination. On the editing canvas, the link card opens the same eligible links (BOX-017). Presentation behaviour stays the same.
  - Test: Unit tests cover parsing, grouping, body shortening, unmatched marks, duplicates, and links. E2E verifies where footnotes appear, entry into PowerPoint, and link typography in the app and PowerPoint. BOX-017 covers opening links from the editing canvas.
  - Principle: Use a visible source mark and its matching definition to decide what becomes a footnote.

### Footnote display labels

<!-- spec:footnote-labels -->
The string after `^` in `[^1]` or `[^AM1]` is shown as written, at the mark and in the definition. Nothing is numbered automatically. Footnotes resolve per page; the same label defined twice on a page is reported as `duplicate-footnote` and both are kept. An undefined mark is shown as `[^label]` with no further diagnostic. Marks in the body and subtitle are small superscripts; labels in the definitions at the bottom are at the normal height. Drawing, local editing, HTML, PDF and PowerPoint use the matching label and never rewrite the source. Speaker notes are not part of a page's footnote definitions.
<!-- /spec:footnote-labels -->

## Core tree

- **LANG-013 (agreed)** The core tree is the internal tree made by reading a `.koma` file; it is not a published text language.

  **How to write**

  Nothing is written by hand. There is no text form for reading or writing the core tree; the `.koma` file is the only original.

  **Details**

  - What it must do (requirements): keep the source (writing back from the GUI touches only the written range, LANG-014, LANG-015); keep meaning (role, content, reading order, footnotes, links) through placement; know where in the source each element came from and whether it can be edited. Drawing and output are made from this tree (the layer boundaries are ADR-0020).
  - Unknown names and attributes are kept, not removed, and reported.
  - Its current form (not a requirement; names, the number of kinds and the mapping to Pandoc may change): the parser scans a `.koma` file into the Koma AST (a unist-compliant syntax tree), and from it a read-only display model (Document) is computed. A box is the general node `koma`; pages and notes are told apart by `role`. Attribute names (such as `layout`) are internal names, separate from the text written (the terms are in `docs/glossary.md`). The text nodes (`p`, `h`, `ul`, `table`, `fn` and so on) are the vocabulary of the current drawing. A function that writes the tree as `[head attributes… children…]` is kept only for tests and debugging, and its output is never read back.

  - Test: Unit tests cover structural diagnostics, retaining unknown names, and debug export.
  - Principle: Separate the internal representation from the one source format that users write.

## Migration

- **LANG-040 (retired, migration complete)** Compatibility parsing, migration diagnostics, and automatic rewriting for `stacks:`, old theme data, legacy CSS variables, and column special cases were removed. CSS and grid describe theme appearance and layout (THM-023 and THM-025).

## Diagnostics

<!-- spec:diagnostics -->
Diagnostics never rewrite the source. For most errors the source is isolated and the rest is drawn; whether export works is given by the Export column (✓ exports, ✗ is refused by `koma export` and the app's export). Severity follows what happens to what was written. An error refuses export or leaves written content out of the output. A warning means the output is made but may differ from the author's intent. A note only informs. `koma lint` and `koma check` exit with 0 when there are only notes, and 1 when there is a warning or an error.

Every diagnostic says how to fix it as well as what happened: what to write or change on which part of which element, with the attribute's name and the value's form when known (`x=40%`, `step=2`). The app says it in English and Japanese; the command line gives a short English fix at the end of each text line and as `advice` in each `--json` diagnostic. Diagnostics marked "one fix" have that fix written by `koma check --write`, and their advice says so. A fix also marked "may change the meaning" can change what is drawn, the structure or what is read, even where the page looks the same: `koma check --write` leaves it, and it is made when chosen one by one in the GUI or with `koma check --write --unsafe` (CLI-010), which the advice names.

Text written for Koma 0.1 is migrated with these fixes (LANG-004, LANG-034). `koma check <file>` lists each `joined-tag`, `figure-caption-split` and `figure-child-unsupported` with its line and changes nothing. `koma check --write --unsafe <file>` writes every fix that may change the meaning, not only those for 0.1 text, and formats the file, so run it on a copy or in a clean Git working tree and review the diff, or choose each fix in the editor instead. A finding whose advice does not name `check --write --unsafe` has no fix and is edited by hand: a caption that starts on the figure's opening line and continues after what is shown (`[figure: Evening tides`), and an element a figure does not show. The first is reported with the detail `opening-line`, and the app and the advice show where to move it: the words after `[figure:` go on a line of their own after what is shown, with the rest of the caption, so `[figure: Before` / `[image:]` / `After` becomes `[figure:` / `[image:]` / `Before` / `After`, `/` marking a new line. `koma check` lists them again until they are gone.
<!-- /spec:diagnostics -->

<!-- spec:diagnostics-table -->
| Code | Severity | Export | Meaning | Fix |
| --- | --- | --- | --- | --- |
| `missing-colon` | Error | ✓ | An element-shaped line (LANG-006 (a)–(c)) has no `:`. It is not an element, goes in no bare-text box, and is not drawn. A multi-line form is held back with its content and children (LANG-005, LANG-008) | Write `:` at the end of the tag (after the name, when a known tag name is followed by a word); one fix, may change the meaning. To keep it as text, start the line with `\` |
| `joined-tag` | Error | ✓ | A tag's first word joins its name, `#id` and classes (`[box#id.card:`), a form retired in 0.2. The element is not drawn and is held back with its content and children, like a multi-line `missing-colon` (LANG-004) | Write a space before each `#id` and class (`[box #id .card:`); one fix, may change the meaning (`koma check --write --unsafe`, or in the editor) |
| `bare-word` | Warning | ✓ | A word without `=` in a tag. Its source is kept, but it does nothing (LANG-004) | Write it as `key=value` or remove it (`rtl` too; no fix offered) |
| `group-attribute` | Warning | ✓ | An attribute other than `#id`, classes, `step` and `step-effect` in a group's tag. Kept, but has no effect (LANG-027) | Remove it, or write it on an element inside |
| `empty-group` | Warning | ✓ | A group with nothing inside. Kept, and draws nothing (LANG-027) | Remove it, or put elements in it |
| `reserved-setting` | Warning | ✓ | The setting key `koma` is reserved for the future and sets nothing (LANG-002) | Remove the line |
| `unsupported-declaration` | Error | ✓ | A `::: name` at the root is an unsupported declaration; its source is kept up to the matching `:::` and not applied (LANG-002) | Write CSS in the document settings' `css:` |
| `citation-unsupported` | Warning | ✓ | Citations `[@key]` are not supported and are shown as written (LANG-011) | Use a footnote `[^label]` |
| `empty-span` | Warning | ✓ | `[]{.class}` or `[ ]{.class}`: brackets with no text, or only spaces, are not a span and are shown as written (LANG-011) | Write text inside, as `[answer]{.blank}` or `[\_\_\_\_]{.blank}` for an answer blank |
| `empty-definition` | Warning | ✓ | A line with only a colon is drawn as text with no description (LANG-030) | Remove the line (one fix, may change the meaning) |
| `unknown-class` | Warning | ✓ | The class in `[text]{.class}` is written in neither the theme's CSS nor the document's `css:`. The text is drawn as is (LANG-011) | Use `.chip`, or write the class in the document's `css:` |
| `theme-slot-no-geometry` | Warning | ✓ | A sample in a theme document that names a frame has no valid position and size, so it defines no frame (THM-011) | Write `x`, `y`, `w`, `h` in `%` or `px` |
| `theme-slot-duplicate` | Warning | ✓ | A second sample in a theme document defines the same frame; the first is used (THM-011) | Remove the second, or rename the frame |
| `theme-layouts-unused` | Note | ✓ | The document’s theme folder (for a theme document, its own folder) holds a `layouts/` folder; Koma does not read it (THM-002) | Nothing has to change; define layouts in `theme.koma` |
| `type-not-set` | Note | ✓ | The `size` is paper and there is no `type`; the document is drawn as slides (PAGE-003) | Write `type: article` for a document, `type: poster` for a poster, or `type: slide` to keep slides on paper |
| `type-unused-feature` | Note | ✓ | A document or a poster holds something only slides use (speaker notes, `step`, `skip`, `duration`, `total-duration`); the source keeps it and it is not used (PAGE-003) | Nothing has to change |
| `delimiter-text-reserved` | Warning | ✓ | Text after `===`, `---` or `+++`. It is a reserved area and means nothing (LANG-003) | Remove the text after the delimiter |
| `unclosed-settings` | Error | ✗ | `===` or `---` settings do not close; isolated up to the next `+++`. For a page's `---`, adds "a page break is `+++`" (LANG-020) | Add the closing line |
| `bad-yaml` | Error | ✗ | The settings YAML cannot be read; none of the block is applied (LANG-021). Suggests quoting a value with `:`, and for a page's `---` adds "a page break is `+++`" (LANG-020) | One `key: value` per line, indented with spaces |
| `duplicate-setting` | Error | ✗ | The same setting key twice | Remove one |
| `unknown-setting` | Warning | ✓ | An unknown setting key; its source is kept | Fix the spelling or remove it |
| `bad-setting-line` | Warning | ✓ | A line that cannot stand in a settings block | Write it as `key: value` |
| `setting-out-of-scope` | Warning | ✓ | A document-only setting (`title`, `size`) on a page. On the first page, adds that document settings go in `===` (LANG-020) | Move it to the document settings |
| `setting-not-applied` | Warning | ✓ | A written setting takes no effect (such as `logo-alt` with no image in effect) | Write the setting it pairs with, or remove it |
| `misplaced-settings` | Error | ✓ | A `---` in column 0 after a page's content. That one line is not shown and later lines are not isolated; adds "a page break is `+++`". A second settings block in the preamble is isolated (LANG-020) | `***` for a horizontal rule, `+++` for a page break (two fixes) |
| `tab-indent` | Warning | ✓ | A line inside an element indented with a tab. Read with the tab as two spaces it would be an element at that depth, but as written it is drawn as text (LANG-019) | Turn the tab into two spaces (one fix, may change the meaning) |
| `root-outside-math` | Warning | ✓ | `√` before a digit, letter or bracket outside math. Only the sign is drawn, without the bar over the radicand (LANG-011) | Write `$\sqrt{…}$` (one fix, may change the meaning) |
| `dashes-not-rule` | Warning | ✓ | A line of only `---` inside an element or bare text. It is not a rule and is shown as written (LANG-011) | For a horizontal rule write `***` (one fix, may change the meaning) |
| `misplaced-scoped-block` | Error | ✗ | `:::` is a reserved mark with no use. In the document's preamble or on a page, it is isolated up to the matching `:::` (LANG-002) | Write CSS in the document settings' `css:`, and select pages with the page `class` and `page.class` |
| `css-file-unavailable` | Error | ✗ | The CSS file `css:` points to is not in the document's folder, cannot be read, is not UTF-8, or is too large. Only that file is left out (LANG-002) | Fix the path, or put the file in the document's folder |
| `unclosed-notes` | Error | ✗ | Notes `"""` do not close; isolated up to the next page break | Add the closing `"""` |
| `unknown-note-attribute` | Warning | ✓ | An unrecognised attribute on the notes' opening line, including the retired `speak` (LANG-004) | Remove the attribute |
| `unclosed-memo` | Error | ✗ | A memo's `:::` does not close; isolated up to the next page break (LANG-048) | Add the closing `:::` |
| `unknown-memo-attribute` | Warning | ✓ | An unrecognised attribute on a memo's opening line (LANG-048) | Remove the attribute |
| `notes-time` | Note | ✓ | The page has no `duration:` and the first line of its notes (blank and `;` lines aside) has the form `0:59 + 0:04 = 1:03`. Notes are not read as time (LANG-029) | Move it to the page's `duration:` (one fix, may change the meaning: the value right of `=`, else the sum; notes with nothing else are removed with it) |
| `flow-over-slots` | Warning | ✓ | The page's area where elements written directly on the page without `x` and `y` flow (inside the page's padding) overlaps the rectangle of a frame written on the page (`title`, `main` and so on). Drawn as is (LANG-008) | To put it in the body frame, write it inside `[main:]` |
| `unknown-tag` | Error | ✓ | A tag neither built in nor in the theme. That element is not drawn (LANG-006) | Fix the tag name or define it in the theme. To keep it as text, start the line with `\` (`\[Note: …]`) |
| `unclosed-element` | Error | ✓ | An element has no closing `]`. Its tag line stays in the source but is not drawn, and directly on a page the bare text up to the end of the page makes no box (LANG-008) | Add a `]` at the same depth |
| `stray-close-line` | Note | ✓ | A line of only `]` with no matching opening | Remove it, or write `\]` |
| `deep-heading` | Note | ✓ | A heading written with `##` to `######`. It is read as a heading one level deeper per mark, and looks the same as `#` (LANG-011, LANG-017) | Write it with one `#` (one fix, may change the meaning) |
| `name-without-colon` | Note | ✓ | A bracketed line with only a name, and a known one (a built-in tag name, a theme's tag or frame name: `[title]`, `[box]`). Without `:`, it is drawn as text. Unknown names (`[AM1]`, `[NOTE]`) are not reported (LANG-006) | For an element, write `:` (`[title:]`); to keep it as text, `\[` also works |
| `unclosed-fence` | Warning | ✓ | A code or math fence does not close | Add the closing mark |
| `duplicate-slot` | Warning | ✓ | The same slot twice on a page. Both are drawn, overlapping when they have no position (LANG-007) | Write positions, or keep one |
| `slot-not-in-layout` | Warning | ✓ | A slot the layout does not have | Choose a layout with that frame, or use another element |
| `unknown-layout` | Warning | ✓ | An unknown layout name; drawn with `content`'s placement (LANG-010) | Use `cover`, `section`, `content`, `blank`, or a layout the theme defines |
| `custom-layout-unresolved` | Warning | ✓ | A theme layout cannot be resolved | Write the layout's frame elements directly on the page, not inside other elements or between bare text |
| `complex-title-content` | Warning | ✓ | `title` holds paragraphs, a list, a table or child elements (LANG-017) | Make the title one paragraph, and move lists, tables and elements to `[main:]` |
| `duplicate-attribute` | Warning | ✓ | The same attribute twice; the first takes effect (LANG-004) | Keep one |
| `presentation-attribute` | Warning | ✓ | A look written as an attribute (`gap=`, `opacity=`, `color=`, `fill=`, `stroke=` and the like). Looks go in classes or `style`, so it has no effect; the source is kept (LANG-004) | Move it to `style` (one fix when `style` can read the value; may change the meaning) |
| `unknown-attribute` | Warning | ✓ | An attribute with no prefix that the language does not have (`[box foo=1: …]`). It has no effect; the source is kept as written. A look's name is `presentation-attribute`, and attributes starting with `data-` are not reported (LANG-004) | Check the spelling. For your own attribute, add `data-` (`data-foo=1`) |
| `line-label-content` | Warning | ✓ | A line's body holds a block other than one paragraph (a list, a table, a heading, a second paragraph, or a child element) | Keep the line label as one paragraph of text, math, or line breaks, and move other blocks into a box |
| `label-at-unused` | Note | ✓ | `label-at` or `label-side` on a line that has no label text; it has no effect and the source is kept | Write label text in the line's body, or remove `label-at` / `label-side` (one fix) |
| `line-no-height` | Warning | ✓ | `h` on a line. A line runs from end to end and has no height, so it has no effect (LANG-004) | Remove `h` (one fix); move the ends with `x1`, `y1`, `x2`, `y2` |
| `invalid-unquoted-scalar` | Warning | ✓ | An unquoted value that is none of a word, a number, a percentage, a dimension or a value starting with `#` (`src=assets/a.svg`, `alt=日本語`, `f=drive(t)`). The source is kept and it reads as a string (LANG-036) | Put the value in double quotes (one fix; `koma format --write` writes it too) |
| `image-body` | Error | ✓ | Text written in the body of an image (`[image:]`). An image has no body, so the source is kept and not drawn (LANG-034) | For a caption, wrap it in a figure and write the text after the image (`[figure:` … `]`; one fix, which may change the meaning) |
| `figure-attribute-ignored` | Warning | ✓ | `src`, `alt` or `crop` on the tag of a figure that holds an `[image:]`, or an `#id`, class, place, size, `style`, `step` and the like on the `[image:]` inside a figure. A figure takes its picture from the `[image:]` and its place and look from the figure, so these have no effect; the source is kept (LANG-034) | Remove it, or move it where it counts (the picture to the `[image:]`, placing to the figure) |
| `figure-child-unsupported` | Error | ✓ | An element in a figure that is not one a figure shows (an image, chart, diagram, math or code). The source is kept and it is not drawn (LANG-034) | Move it out of the figure. A table has its own caption, so it is not wrapped in a figure |
| `figure-caption-split` | Error | ✓ | A figure's caption text is written on both sides of what it shows, so the caption is not one run of source. The figure is held with its content and not drawn (LANG-034) | Write the caption in one place, before or after what is shown; one fix moves it after, a blank line between its parts, and may change the meaning. A caption that starts on the opening line has no fix (detail `opening-line`): move the words after `[figure:` onto a line of their own after what is shown |
| `legacy-page-grid` | Warning | ✓ | The theme's or the document's CSS writes a grid on `page` (`display`, `grid-template-rows` and the like). The layout's grid is the page body's now, so those declarations are left out and the rest of the rule applies (THM-023) | Write the grid on `page-body`; `koma format --write` rewrites it so the frames stay where they were |
| `part-selector-unmatched` | Warning | ✓ | The theme's or the document's CSS names an HTML name Markdown draws (`ul`, `li`, `strong` and the like) in a form that selects nothing (`ul { … }`, `box > li { … }`). That rule alone is not applied (LANG-038) | Write a part inside an element (`box li { … }`), a part alone (`li { … }`), or parts joined by `+` (`p + ul { … }`). Style text with text classes (LANG-011) |
| `role-contrast` | Note | ✓ | The automatic text colour chosen on a role colour does not reach a 4.5:1 contrast ratio. | Adjust the role colour or specify a text colour that reaches at least 4.5:1. |
| `radius-on-ellipse` | Warning | ✓ | `radius` on an ellipse shape. An ellipse has no corners, so it has no effect; the source is kept (LANG-041) | Remove `radius` (one fix) |
| `shape-border-radius` | Warning | ✓ | `border-radius` in a shape's `style`. A shape's corners are its `radius` alone, so it has no effect (LANG-041) | On a rectangle, move it to `radius` (one fix; it may change the meaning); on an ellipse, remove it (one fix) |
| `unknown-target` | Warning | ✓ | The `#id` in a line's `from` or `to` is not on the same page (missing, or on another page). The line is not drawn; the source is kept | Write the `#id` of an element on the same page, or give the end as coordinates |
| `line-end-overridden` | Warning | ✓ | `from` and `x1`, `y1` (or `to` and `x2`, `y2`) on the same end of a line. The connected end wins and the coordinates have no effect | Remove the coordinates |
| `line-points-overridden` | Warning | ✓ | A line with `points` also has `x1`, `y1`, `x2`, `y2`, `from`, `to` (with sides and positions) or `route`. `points` wins and the rest have no effect | Remove all but `points` |
| `missing-unit` | Warning | ✓ | A length without a unit | Write `%` or `px` (`x=40%` and the like) |
| `bad-unit` | Warning | ✓ | A unit that is not accepted | Use `%` or `px` (`w=40%` and the like) |
| `bad-value` | Warning | ✓ | A value of the wrong type or range (`step`, `style`, `marker` empty or with a line break, escapes in quotes and the like). A list that cannot be read (a trailing comma, an empty item, a parenthesis left open), a list with another number of items than its attribute takes (`crop` 4, `domain` and `range` 2, `points` two or more lists of two numbers), an expression in a list whose attribute takes none, or an unquoted value starting with `{` (LANG-037). A curve's `f` cannot be read or uses an unknown name (named), `range` is not two different values, or a `functions:` definition cannot be read or is recursive (LANG-031) | Fix the value. The command line gives each attribute's form (`step=2`, `rotate=15`, `dir=rtl`, `crop=(0, 0, 10%, 0)`, `paginate: true` and so on) |
| `text-marker` | Warning | ✓ | Text in a callout's `marker=` (not one emoji or symbol, as `marker=Note`). Kept, and 💡 is drawn (LANG-028) | Write one emoji or symbol, or `none`. Write a text heading as a definition list (a term on one line, its description on the next starting with `: `; LANG-030) |
| `zero-size` | Warning | ✓ | `w=0` or `h=0` | Write a size or remove the attribute |
| `bad-size` | Warning | ✓ | The document's `size` cannot be read | Write `16:9`, `4:3`, a paper size such as `A4 landscape`, or two lengths such as `1280 x 720` |
| `bad-weight` | Error | ✗ | `weight` is not a positive number (LANG-023) | Use a positive number (`weight=2` and the like) |
| `split-unresolved` | Error | ✗ | `[row:]` inside a parent without a decided height | Give the parent a height (`h`, or a frame with a height) |
| `step-effect-unused` | Note | ✓ | The element shares its parent's step or neither it nor any descendant has a step. | Set the effect on the parent or use a separate step. |
| `step-css-motion-not-exported` | Note | ✓ | Authored CSS motion on a stepped element is omitted from PowerPoint. | Use `step-effect` for the entrance effect in PowerPoint. |
| `unsupported-rotation` | Warning | ✓ | `rotate` on an element that cannot rotate | Remove `rotate`, or rotate an element directly on the page without nested elements |
| `missing-logo-alt` | Warning | ✓ | The logo image has no alternative text (LANG-025) | Write `logo-alt` (`logo-alt: ""` for decoration) |
| `duplicate-footnote` | Warning | ✓ | The same footnote defined twice on a page (LANG-024) | Remove one |
| `duplicate-id` | Warning | ✓ | The same `#id` twice | Rename one `#id` |
| `font-unavailable` | Warning | ✓ | A face the document names is not on the computer; another face is drawn (THM-013) | Install the face, or use a face koma ships (sans, mono) |
| `chart-not-number` | Warning | ✓ | A cell of a chart's value columns is not a number (`1,234`, `12%`, `3 s`); it is drawn as a missing point, the first such cell's row and column said (CHT-002) | Write the number without separators or units |
| `chart-data-conflict` | Warning | ✓ | A chart's data is written in more than one of its body's CSV, `src` and `f`; the source is kept and only the frame is drawn (CHT-002) | Keep one |
| `chart-no-data` | Warning | ✓ | A chart has no data, or a header row alone (CHT-002) | Write a header row and rows of values |
| `csv-uneven` | Warning | ✓ | Rows of a CSV/TSV have different numbers of columns; missing cells are left empty | Give every row as many items as the first |
| `animation-static` | Warning | ✓ | Animation was left out of still output (PDF, PNG, PowerPoint) | Nothing to do (a notice). Export HTML or present to keep the motion |
<!-- /spec:diagnostics-table -->

Internal structural findings are reported for malformed core trees (LANG-013). They normally cannot come from authored source.

| Code | Severity | Export | Meaning | Fix |
| --- | --- | --- | --- | --- |
| `root-not-container`, `not-a-page`, `unknown-head`, `misplaced-child`, `mixed-free-box` | Warning (`root-not-container` is Error) | ✓ | Invalid core tree shape. | Report the problem. |

Browser-free CLI checks (CLI-003) read `theme.koma` from the document folder to resolve names. Only when the theme cannot be read does a potentially theme-specific name get `theme-tag-unchecked` (LANG-006).

## CSS on stepped elements

- **LANG-047 (agreed)** An authored CSS animation or transition on a stepped element plays in presentation and HTML. PowerPoint retains the entrance effect and reports omission of the CSS motion with `step-css-motion-not-exported`.

  **How to write**

  Use the existing CSS syntax. For example, apply `box.reveal { animation: slide-in 300ms; }` to `[box .reveal step=1: …]`.

  **Details**

  - The note applies to an element with a valid `step` when authored theme or document CSS sets nonzero `transition-duration` or an `animation-name` other than `none`. The built-in entrance effect itself (LANG-045) is outside that check.
  - Presentation, HTML, and embeds play the authored CSS motion, including when it coincides with an entrance effect. See the [document CSS rules](language.md).
  - Give one informational `step-css-motion-not-exported` finding per affected element in Problems and `koma check`. Advise using `step-effect` to obtain a PowerPoint entrance. There is no automatic fix for mapping arbitrary CSS motion to the three effects. A note alone does not fail `koma check`.
  - Suppress `animation-static` on the same element. PDF and PNG still use their normal static output.

  - PowerPoint: Export the element's entrance effect (EXP-009). Independent CSS motion stays in the formats that support it.
  - Test: Unit tests cover CSS transitions and animation on stepped elements, absence of the note without `step`, and suppression of a duplicate `animation-static` finding. E2E verifies the note in Problems and that exported PowerPoint contains the entrance effect alone.
  - Principle: CSS controls motion where it is supported. Report the omitted part where it is authored when a target cannot carry it.
