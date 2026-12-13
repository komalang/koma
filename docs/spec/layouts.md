# LYT: Layouts and slots

These requirements are agreed.

Slide layouts provide slots for the title, subtitle, body, and other content. The layout and theme place each slot. Authors click a slot to edit it, and can place boxes freely when a slot is unsuitable.

Keep the file readable as Markdown. Free boxes may carry explicit coordinates. The layout and authored structure position remaining content while accommodating different themes and page sizes.

Use slot for a named position and box for a freely placed element.

## Layouts and placeholders

- **LYT-001 (agreed)** A slide's frontmatter `layout` selects its slide layout. The layout defines available content and value placeholders as follows.
  - `title` (Cover) has title and subtitle.
  - `section` (Section) has title.
  - `title-body` (Title and Body) has title and body and is the default in this list.
  - `title-lead-body` has title, lead in the subtitle slot, and body.
  - `two-cols` has title, left, and right.
  - `image-right` has title, body, and right.
  - `title-only` has title.
  - `blank` has the full-page body.
  - Every layout has the footnote area (LYT-012) without a placeholder. The document controls the label above the title separately (LYT-013).
  - In a layout with no content slot, preserve content after the title in the title slot so the author can change layouts without loss.
  - The theme distinguishes a cover subtitle from a single lead below the title in Title, Lead and Body.
  - In the first slide without its own frontmatter, use document frontmatter `layout`.
  - Report an unknown layout setting and draw the Title and Body fallback.
  - Test: Unit tests cover reading layouts. E2E checks that each layout draws its slots.
  - Principle: Use the written layout name and the terminology in the glossary.
- **LYT-002 (agreed)** The authored element determines its slot.
  - Use named elements such as `[label: …]`, `[title: …]`, `[subtitle: …]`, `[main: …]`, optional `[footer: …]`, and cover `[authors: …]`, `[affiliations: …]`, and `[date: …]` (LANG-007). Use `[box slot=name: …]` for a named theme slot. An unpositioned element uses the layout slot (LYT-003).
  - A `#` heading in bare text or inside an element remains a local heading at h3 or below (LANG-011, LANG-017). Write a title in `[title:]` and a subtitle in `[subtitle:]`.
  - Apply the title style to `[title:]`. The theme distinguishes a cover subtitle from the usual one-line subtitle underneath the title (LANG-010).
  - Top-level bare text flows in the page area. Use `[main: …]` for the body slot (LANG-008).
  - Report a slot absent from the layout as `slot-not-in-layout` and keep the content visible. Without a written position, draw it below the layout slots to avoid overlap.
  - Draw every occurrence of a duplicate slot separately and report `duplicate-slot` (LANG-007).
  - Draw positioned elements freely. Keep presenter notes outside the slide. Collect footnote definitions written within any element for the page footnote area (LYT-012, LANG-024).
  - Test: Unit tests keep a heading and `---` at the start of the body in that body. E2E checks columns with text and figures. LANG-008 tests bare text and LANG-007 and LANG-010 test slot names and missing-slot notices.
  - Principle: Source elements determine slot roles and contents.
- **LYT-003 (agreed)** Render each slot in a container in the named layout grid. Theme CSS determines its position and size. Content starts at the top and can overflow without shifting other slots. An empty slot, a multi-line title, or content extracted to a box preserves the other slots' geometry. Built-in themes position slots for every built-in layout.
  - Test: E2E checks paired columns, a figure on the right, stable body geometry with a longer title or empty slot, and placement after changing theme.
  - Principle: Keep slot geometry explicit in the theme so inner content cannot move unrelated slots.

## Editing

- **LYT-004 (agreed)** Show empty layout placeholders only on the editing canvas, with a muted label and faint outline (LYT-005). Show placeholders only for slots available in the layout. The footnote area has no label or outline. Name every built-in slot (label, title, subtitle, authors, affiliations, date, main, footer, and a layout's left, right and figure) in the interface's language, and follow a change of language at once; a slot named by a theme or an author shows that name. The labels help authors start editing, and are outside the normal rule for explanatory copy (SET-003).
  - Empty non-cover lead, footnote, and value areas reveal their names on hover where applicable.
  - The empty element label uses the position, font size, line height, and weight of one line of entered text, with lower opacity. Follow the current cover, section, or content layout. Omit labels from output.
  - Test: E2E checks three themes and requires label and written text to agree in size, line height, and weight, with glyph tops within 1 px.
  - Principle: Placeholder hints apply only on the editing canvas.
- **LYT-005 (agreed)** A first click selects the slot and shows role and corner handles (BOX-001). A second click or Enter opens the editor inside the slot, replacing the rendered content and placing the caret at the click position (BOX-011, BOX-012). Use the shared fine grey slot outline, without the accent border used for editing boxes. Empty slots use their faint placeholder. Filled slots show the outline during editing or hover. Its colour, weight, and bounds stay stable. Omit it for cells and value fields. Keep list markers, numbers, spaces, and glyph positions aligned with rendering. An item with no words keeps one line's height. Unless a theme, deck or element sets its own marker (THM-008), a numbered list counts in decimal at the first level, `lower-alpha` at the second and `lower-roman` deeper, in the editor, on the page and in PowerPoint export. Item spacing is normally 0.8 times font size (`--koma-item-gap`, THM-001), half for nested lists, and on a slide can shrink to 0.35 times font size for fit (LYT-017); a document or a poster keeps its kind's item spacing (PAGE-004). Drag selects text. Escape or clicking outside closes the editor. Keep edits inside the same element and page. A body heading remains a body heading (LYT-002). Write standalone delimiter-like lines with a leading backslash outside code and math (BOX-010). The first text entered in an empty one-line slot adds one space after the colon. A multiline body adds structural indentation. Record the first text and required spacing as one edit. Opening and closing, focus changes, or Undo back to the original preserve the source and its original empty form. Boxes use the same select-then-edit pattern and also allow double-click (BOX-001).
  - The first click selects a slot or box. A click on the same selected text element opens editing at that position. Selection alone or opening and closing leaves source and Undo history intact.
  - In a single-paragraph slot, the editor contains only the element's content (LANG-017). Edit delimiters in the source pane. Clearing the content leaves an empty element such as `[title: ]`.
  - Test: Unit and E2E tests cover selection, second-click editing, text selection, empty slot insertion with one Undo, opening without writes, body-only editing, Enter, Tab, Shift+Enter, clearing content, delimiter-like lines, and the slot outline.
  - Enter and Tab finish a canonical one-line element with committed input. Preserve untouched elements. Avoid automatic focus travel from cover title to subtitle. Undo, Redo, save, and reopen preserve the exact scope.
  - Shift+Enter inserts a source line break in a single-paragraph slot, including label, title, subtitle, footer, authors, affiliations, and date (LANG-011). It stays one paragraph and Enter finishes editing. Backspace at the start of the line deletes the break. During IME composition Enter and Shift+Enter do not insert a break. Edited text remains aligned to the rendered glyphs.
  - Top-level standard semantic slots offered by the layout use the same select-then-click editing. Determine them from semantics and source ownership, excluding a free box with a role or a nested name match. A drag above threshold moves. Modifier-click continues selection. Edit text inherits the rendered face, size, weight, colour, line height and alignment. Hide only the original glyphs and show the shared fine outline. Preserve separate editing for normal body blocks, tables, and maths. Generated fallback and split containers have no aggregate text editor.
  - An empty part of a generated fallback area cannot block clicking or tapping a heading. Text, tables and boxes within it remain individually interactive. Keep hit-testing for explicit and ordinary body slots.
  - Principle: Separate selection from input, and write only the selected slot's content.

- **LYT-006 (agreed)** In a slot editor, Alt+Up or Alt+Down moves the current line, usually a paragraph or list item. Dragging selects text. Use cut and paste to move content to another slot.
  - Test: E2E.
  - Principle: Keep text selection and line reordering distinct and preserve the user's source order.
- **LYT-008 (agreed)** With no selection, show Layout in the slide section of Properties (FP-002). Choosing it writes frontmatter `layout`.
  - Principle: Keep layout selection in one place and write only the layout field.
  - Test: E2E.
- **LYT-009 (agreed)** PDF preserves the drawing. PowerPoint writes one text box per slot at its position and size. Value slots become text boxes. Page numbers use PowerPoint's native slide-number field.
  - Test: Unit tests inspect the PowerPoint text boxes by slot.
  - Principle: Preserve the layout on export and use the native field for slide numbers where available.

## Footnotes, value slots, and cover photos

- **LYT-012 (agreed)** In text, `[^label]` is the mark and a line of `[^label]: text` defines the note (FMT-020). Collect definitions in source order in the layout's footnotes area. The theme controls placement, at lower left in built-in layouts. Empty footnotes have no placeholder.
  - Display the label as written, such as [1] or [a]. The theme decides brackets or superscript.
  - Scope definitions to the slide and move or copy them with it.
  - Draw unreferenced definitions, such as an unmarked source note. Draw a mark without a definition as literal text and report it.
  - A future bibliography citation such as `[@key]` can coexist with these marks.
  - Test: Unit tests cover marks, definitions, labels, and unmatched marks. E2E checks the footnote area.
  - Principle: The reference and definition determine the footnote. The theme controls its location.
- **LYT-013 (agreed)** Value slots show short authored settings and derived values at the template positions.
  - Page frontmatter overrides document defaults without inheriting values from the previous slide. The first page's own settings also take precedence (FMT-004).
  - Built-in values include `label`, `footer`, and `paginate`. A page may disable numbering with false. Derived values are `page` and `pages`.
  - Parse inline Markdown, including emphasis, math, and FMT-019 tags.
  - Omit an empty value slot. Built-in covers omit a page number.
  - In canonical documents, edit explicit `label` and `footer` elements. Labels use semantic slot editing and footers use normal element editing. Preserve unrelated source through Undo, Redo, save, and reopen. Legacy toggles and a `format-footer` text field stay retired.
  - Test: Unit tests cover overrides, absent inheritance, the first slide, and numbering. E2E checks drawing, canvas, and pane operations.
  - Principle: Use the explicit page setting over its document default.
- **LYT-014 (agreed, after the first release)** Automatic placement of a cover photo is outside 0.1.0. Use an explicit figure in the current format. The old `image:` setting and legacy rendering path are unsupported.
  - Principle: Place cover images explicitly through the same image syntax as other pages.
- **LYT-015 (agreed)** The layout picker shows a grid of rendered thumbnails and names. Render sample text at the current page size and theme. Add named theme layouts after the built-in choices (THM-011).
  - The current-layout button and picker use miniature slide previews from the renderer. Reflect aspect ratio, cover metadata, and reserved logo area. Preserve document, actual slides, theme, and output. The basic options use `cover`, `section`, `content`, and `blank`. Append named theme layouts under LANG-010 and THM-001. Preserve selection and keyboard operation. Opening, closing, and focus add no source or history edit. An unknown setting is preserved until explicitly changed.
  - Order the list Title and Body, Title and Body (Two Columns), Cover, Outline if provided by the theme, Section, Blank, then additional layouts. The two-column choice uses `content` with two equal `[col:]` elements and one sample line each. The thumbnail draws fine outlines around them. Read existing Two Columns layout and `[row:]` source.
  - Give add, command palette, and Properties the same choices. Choosing two columns puts existing body text in the first column and a sample in the second. For an empty body use two samples. For a missing body insert before notes or at the page end. Recognise a `content` body containing exactly two columns. Returning to Title and Body unwraps columns and preserves content order. Other changes edit only `layout`. Selecting options does not rewrite existing rows before commit. Each change is one undo step. The palette offers a command for each layout. A new Outline has an empty title and three bare numbered items. Add a label only if the theme declares it.
  - Open to add from the slide list's adjacent layout button (SLD-001), or to change from Page Layout in Properties (FP-002). The button shows the current name.
  - Mark and focus the current layout when opening. Navigate with arrows, confirm with Enter or click, and dismiss with Escape or outside click.
  - A request to open the picker before its deferred code has loaded opens it once loaded, from the same control if that is still shown.
  - Test: E2E checks adding, changing, thumbnails, keyboard choice, and a tap while the picker's code is held back.
  - Principle: Use the actual renderer with the document theme and consistent layout names.

- **LYT-016 (agreed)** Draw the cover subtitle below the title at lead size and colour with normal weight. The theme and slot style can change it (MST-004).
  - Principle: Use the existing typography and slot styles to define how the cover subtitle is drawn.
- **LYT-017 (agreed)** Reduce overflowing slot text down to half size to fit without moving the slot. Apply the same fitting on canvas, thumbnails, presentation and presenter view, PDF, HTML and PowerPoint. HTML includes the fitted sizes and spacing. Keep labels at their original size.
  - For a fixed-height vertically centred text box, the shared renderer reduces the default vertical padding before reducing the font size. Explicit padding follows the normal CSS cascade, and horizontal padding and box dimensions stay fixed. The renderer recomputes automatic padding without writing it to the source.
  - On a slide (a page of kind `slide`, PAGE-003), reduce the stretchable gaps first, together, by one share: list items, consecutive paragraphs and lists under headings from the default maximum 0.8em to minimum 0.35em (half for nested lists), and the block gap around display blocks from its wide value (0.7em of the box's text, capped by `--koma-block-gap`) towards `--koma-block-gap-min` (0.35em; LANG-017). Choose the widest gaps that fit. Reduce font size only if needed at the minimum gaps. `text-shrunk` reports font reduction only. Measure required space at the minimum gaps.
  - A document's or a poster's gaps are never reduced or widened to fit: they keep the fixed spacing of their kind (PAGE-004), and a box whose text does not fit only has its text made smaller. `data-fit-gap` never appears there.
  - Apply the same interval to list items, including ordered and nested lists, outlines, and definitions (LANG-030). Paragraph spacing is separate. Use `--koma-item-gap` and `--koma-item-gap-min`, with the fallback values above. The retired list-specific variable names have no effect. Equal values disable compression. A minimum greater than the maximum clamps the maximum up. Using em keeps proportional spacing across text sizes. Default, Talk and Report use the shared variables.
  - Canvas, presentation, PDF and HTML use the same spacing. PowerPoint writes the fitted paragraph-before spacing without delegating the fit to PowerPoint.
  - The page's bands (THM-023, THM-024): the header and the footer band take their heights first, then a slot in the page's body is fitted in the box its row gives it. A growing footer band moves the main frame's bottom up, and the slot is fitted in that smaller box; the band's own text is fitted within its `max-height` first, down to half. The page's flow is not fitted.
  - Test: Unit tests verify gap-first fitting, the diagnostic threshold, equal spacing bounds, reset, and measurement at minimum gap, and that documents and posters never take their gaps down. E2E compares list placement on canvas, HTML and PDF, and paragraph spacing in PowerPoint.
  - Test: E2E checks a subtitle smaller than the cover title with normal weight and lead colour.

  Principle: Apply the same order of fitting operations and preserve source text. 3 (visible conditions): whether gaps give way follows the page's kind written in the document (PAGE-003), as its text size does (PAGE-004).

## Koma document layouts

<!-- spec:layouts-intro -->
The kinds of `.koma` page, and the default position and size of the generated areas (logo, footnotes, page number, footer, cover fields). The numbers are tuning values of the layout, neither notation nor rules of the language. A theme decides only the look, and a position and size written in the document take precedence (LANG-009).
<!-- /spec:layouts-intro -->

- **LANG-010 (agreed)** A page layout is the pattern of what goes where on a page, chosen with `layout:` in the page settings. It is never guessed from the content.

  **How to write**

  Write `layout: cover` and the like in page settings. There are four basic layouts: the cover (`cover`), the section opener (`section`), the ordinary page (`content`) and the page with no frames (`blank`). Without it, `content`. Written in the document settings, it is the default for every page.

  **Details**

  - `blank` is a layout that only has no frames; it is treated like any other. The logo and `paginate` work as on other layouts (to hide the logo, `logo: none`), and content is placed freely with `x` and `y`. A frame's tag (`title`, `main` and so on) written there is reported as `slot-not-in-layout`, as for a tag with no frame on any other layout.
  - A theme document may add named layouts (THM-011). A table of contents is written as the content of an ordinary page.
  - The cover's frames are the six `label`, `title`, `subtitle`, `authors`, `affiliations` and `date`; there is no `main` frame (a `[main:]` on a cover is reported as `slot-not-in-layout`, like any tag with no frame). The cover stacks the subtitle under the title, then the authors, affiliations and date under it, only those written, in order (no space is kept for what is not written; each has a set height, and adding lines in one never moves the others).
  - An ordinary page's subtitle has room for one short sentence on one line by default. There is no variant for a two-line subtitle. Two-line text itself is not forbidden, and no text is cut. A page that needs more stays an ordinary `content` page, and the author adjusts the subtitle's height and the body's position and height with explicit positions and sizes. Subtitles and labels (`label`) are never shrunk to fit (LYT-017); `koma check --layout` reports when they do not fit. Unless explicit positions and sizes change, pages of the same layout start their body at the same place whatever their headings hold.
  - Columns and rows of content are written with `[col:]` and `[row:]` in the body (LANG-023). A theme may also define default placements for them. The official four themes have only five layouts: the basic four and `outline` for a table of contents. Two columns, a figure with its explanation, three side by side and a summary are made with `[col:]` and `[row:]` in a `content` body; no layouts are added for them.
  - An unknown name is not accepted as an alias: it is reported as `unknown-layout`. The preview uses the `content` placement, but the written settings and body are kept, and tidying alone never replaces them.
  - Posters are outside this rule.

  - GUI: Write a page `layout:` only when it differs from the inherited document setting or `content`. Create page settings if necessary. Remove a matching override and its block if no settings remain. Subsequent changes require an explicit action.
  - Test: Unit tests cover stable title position, official layout count, and samples using `content` and columns. E2E checks the five official layout previews.
  - Principle: Use the theme CSS grid for cover slots and title line behaviour (THM-023).
- **LANG-025 (agreed)** A logo is an image written in the document or page settings, drawn in the top right place the layout sets aside.

  **How to write**

  Write `logo` (the image's path, relative inside the document's folder) and `logo-alt` (its alternative text) in settings. In the document block they are every page's default; in a page block they apply to that page only (LANG-020). To leave it off a page, `logo: none`.

  **Details**

  - Written nowhere, there is no logo, and no empty place is left. There is no notation for its position.
  - Not written, `none` and an empty string are read as different things (not mixed up as truthiness).
  - The alternative text goes with `logo` as a pair. A page that replaces the image does not inherit the document's `logo-alt`. A page may rewrite only the `logo-alt` of an image it inherits. An image in effect without alternative text is reported as `missing-logo-alt` (warning) and is not taken as decorative. Only `logo-alt: ""` makes it decorative; nothing is guessed from the file name or the document's name. A `logo-alt` written with no image in effect is `setting-not-applied` (warning).
  - The layout decides the place, and the theme only the look (LANG-009). The cover, section opener and ordinary page all use the same top right place. On a page with a logo, the layout first takes that place and the gap, and sets the default width of label, title and subtitle to its left. Nothing overlaps. The widths are tuning values of the layout, neither notation nor rules of the language (the values: the logo at 80% from the left and 3% from the top, 15% wide and 10% high, with a 3% gap; headings that would meet it end at 77% from the left; an ordinary page's label and title are 72% wide).
  - A layout never hides the logo implicitly; hiding it is written as `logo: none`.
  - Elements with their own positions are never rewritten to avoid the logo. Overlaps and overflow are reported by `koma check --layout`.
  - The image fits its place keeping its aspect ratio (never cut or stretched), aligned to the top right. Slides do not change colour with the app's light or dark mode, so there are no separate light and dark images.
  - Over the page's bands (THM-023): the logo is placed at its corner from the page's top left, as an element with `x` and `y` is; it is not drawn in the header band and takes none of its height.
  - Meaning: the logo is generated, owned by the document or page settings (ADR-0020). In HTML it sits in the page's heading area, outside `hgroup` (which cannot hold the logo's image). No free element is made.
  - The image uses the same lookup, sanitising and bundling into exports as other images. No outside image service or new permission is used. A missing image is reported by `koma check`, like other images, and export stops, naming the page.

  - GUI: Clicking the logo opens its Properties controls. A document logo picker copies the asset under `assets/` and can remove it. A page can inherit, replace, or hide the logo and set alt text. Write only the settings lines.
  - Test: Verify fit with fictional wide and tall logos and long Japanese titles and subtitles.
  - Acceptance: Unit tests cover inheritance, `none`, empty and missing alt text, source round trips, missing files, unknown layout, and an unused alt warning. E2E covers placement across three roles and explicit geometry, long titles, wide and tall logos, no reservation without a logo, and settings-only writes. Check inclusion, position, and alt text independently in HTML, PDF, and PowerPoint, and document format limits.
  - PowerPoint: Write the image at its drawn position and use `descr` for alt text. Explicit empty alt sets the decorative flag. Missing alt leaves the description absent. The file name is never substituted, as for Markdown images.

  Principle: Use a path and alt text to declare the image. Assign its location through the existing layout.

### Footnote and page number placement

<!-- spec:footnote-placement -->
Footnotes (LANG-024) are gathered in the page's footer band (THM-024), 5% from the page's left edge, in the order their definitions are written. Their width is what remains after the left 5%, the common physical margin used by the page number at the lower right, the actual `current / total` and a 1em gap. A page without a number uses the full width.

The page number `current / total` at the lower right stands right of the body's right edge, with the same margin in logical px from the right and bottom edges: the common `--koma-counter-margin`, by default 3% of the page height (32.4 px on 1920×1080).

The baseline of the footnotes' last line aligns with the page number's baseline, and more lines grow upward, the body above giving up as much room. Footnotes sit at the bottom even on a page without a number. Short items stand side by side and wrap between items; a long item wraps inside, never separating its mark from its first word.
<!-- /spec:footnote-placement -->

### Explicit footers and footnotes

<!-- spec:footer -->
`[footer: sources and the like]` is an element directly on any page, selected, moved, resized and edited like any other. It is never added automatically to a new page. Its default frame, the same on every layout, is one line at 5% from the left, 68% wide (89.5% from the top, 7.5% high). A footer frame declared by the theme is used if there is one. A footer with no position or height written stands in the footer band at the frame's left edge and width (THM-011, THM-024): the bottom of its last line's text sits on the page number's line, 3% above the page's bottom, and more lines grow upward at the same size, the body above giving up as much room, up to the band's `max-height` (one third of the page inside its padding unless the theme sets it); beyond that the text shrinks (down to half), and if it still does not fit, this is reported. A footer with `y` or `h` written keeps that position and height, from the page's top left; with `h`, the height is fixed and the text shrinks to fit.

The page's footnotes follow the first explicit footer's content after a 0.5em gap, and move with it. In the footer band, the last line including the footnotes sits on the page number's line and the footer moves up by that much; a footer placed with `y` or `h` leaves its footnotes in the band. The footer and the generated footnotes are separate areas: editing the footer never mixes in footnotes, and footnote definitions and the page's text are never moved or copied. Several footers are not joined; they stay separate and are reported as `duplicate-slot`. A nested footer, or a box merely given `role=footer`, is never where footnotes go.

Without a footer, footnotes stand alone in the footer band. The page number stands at the lower right whatever the footer does. The editor, HTML, PDF and PowerPoint use the same placement; overflow off the page is reported by the layout check.
<!-- /spec:footer -->

### Grouping cover authors and affiliations

<!-- spec:cover-group -->
On the cover, the authors and affiliations stand close together as one group, with a small break before the date. By default the authors are 5% of the page high, the affiliations 6.5% (room for two lines) and the date 4.5%, with a 1% gap before the date when authors or affiliations precede it. Fields not written leave no height, and a date with nothing before it has no gap. Coordinates and sizes written for a field take precedence; the source, title, subtitle and text look are not changed.
<!-- /spec:cover-group -->
