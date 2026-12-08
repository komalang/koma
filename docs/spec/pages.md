# PAGE: Page sizes and document kinds

These are agreed rules. One engine and format serve slides, articles, and posters. Select the document kind and page size independently in the document settings.

The same format supports slide decks, paged material such as A4 articles, and large single-page posters.

- **PAGE-001 (agreed)** The size of the pages is chosen with `size` in the document settings. The size decides only the pages' dimensions and the PDF's paper size.

  **How to write**

  Write `size: 4:3`, `size: A4`, `size: A4 landscape` or `size: 1080 x 1920` in the document settings. Without it, `16:9`.

  ```koma
  ===
  type: article
  size: A4
  ===
  ```

  **Details**

  - Screen ratios: `16:9` (1920×1080), `4:3` (1440×1080).
  - Paper sizes: `A5`, `A4`, `A3`, `A2`, `A1`, `A0`, `B5`, `B4`, `letter`. An orientation may follow, as in `A4 landscape`; portrait is the default.
  - Dimensions written directly: `1189mm x 841mm`, `1080 x 1920` (logical px without a unit).
  - `aspect: 4:3` of FMT-002 means the same as `size: 4:3`.
  - The size never decides the kind (PAGE-003): any kind takes any size. For example: slides at 16:9 (no `size`), slides on A4 landscape (`size: A4 landscape`, a lecture handout to print), a portrait A4 document (`type: article`, `size: A4`), a 4:3 document read on screen (`type: article`, `size: 4:3`), a portrait A0 poster (`type: poster`, `size: A0`), a poster for an upright screen (`type: poster`, `size: 1080 x 1920`).

  - Acceptance: Changing the size updates the canvas, thumbnails, snapping bounds, and export dimensions. The document kind, theme values, and controls are unchanged.
  - GUI: Select Page Size in the Document tab. Common sizes for the current kind come first, then a separator and the remaining sizes. Slides show `16:9` and `4:3`, articles show `A4`, `A4 landscape`, `letter`, and `A5`, and posters show `A0`, `A1`, and `A2`. Use Other… to set custom dimensions.
  - Test: Unit tests cover size names, orientations, dimensions, units, and independence from document kind. E2E checks that `size: A4` produces a portrait page and that the order of the choices changes by kind.

- **PAGE-002 (agreed)** Paper sizes are converted to logical px at 96 logical px to the inch (the same as CSS px).

  **How to write**

  On paper pages too, an element's `x`, `y`, `w`, `h` are written in these logical px (the coordinate system of FMT-008, extended to the page's size). For example, portrait A4 is 794×1123, and portrait A0 is 3179×4494.

  - Test: Unit tests check the conversion table.
- **PAGE-003 (agreed)** The document kind (slide, article or poster) is chosen with `type` in the document settings. Without it, the document is slides. The kind decides how the document is used.

  **How to write**

  Write one of `type: slide`, `type: article` or `type: poster` in the document settings. Without it, `slide`. It can be written in the document settings only, not in a page's settings (`---`). The retired `kind:` key is unknown. Use `type: article` for an article.

  ```koma
  ===
  title: Field notes
  type: article
  size: A4
  ===
  ```

  **Details**

  - The kind is never inferred from the size (PAGE-001). A document without `type` is slides whatever its `size`, so existing documents read as before.
  - A value it does not read (`type: slides`, `type: report`) is drawn as slides and reported as `bad-value` (a warning); the source stays as written. `type` in a page's settings is `setting-out-of-scope`.
  - Slides are shown one page at a time and presented, with the presenter view, speaker notes, animation, skipped pages (`skip`) and planned times (`duration`, `total-duration`). An article is read page after page, from the top. A poster is one large page looked at by zooming and moving; it is usually one page, but may have more.
  - The kind does not change the notation (elements, attributes, layouts, the document's CSS), the page size, or the formats a document exports to. In an article or a poster, speaker notes, animation, `skip` and `duration` stay in the source and are kept through reading and saving; they are only not used.
  - `paginate` defaults to off for slides and posters and on for articles; `paginate` written in the document or a page decides (LANG-020).
  - Notes (the lightest level; exit code 0): `type-not-set` when there is no `type` and the `size` is paper ("this document is drawn as slides; write `type: article` for a document, `type: poster` for a poster"). With `type: slide` written, nothing is said (slides on A4 landscape, for example). `type-unused-feature` on each line where a document or a poster has speaker notes, animation (`step`), `skip`, `duration` or `total-duration`.

  - GUI: Choose the kind in Create New (SLD-016). Change an existing document's kind by editing `type:` in Source. Undo and Redo work as for any source edit.
    - The Type switch sits beside the Themes heading in Create New. A new article starts with a cover and a flowing page, and the app writes `type: article` and A4. A new poster starts with one flowing page, and the app writes `type: poster` and A0. A new slide deck uses the default type.
    - English uses Slide, Article, and Poster for the kinds and Document for the whole item. For articles and posters, the English interface uses Page in Add Page, Page Layout, and Pages. Japanese continues to use ページ for every kind.
    - Slides have a left slide list and a single page on the canvas. Articles have a left page list and a scrolling canvas showing pages in reading order. Edit the visible page. A single-page poster fits on the canvas without a list and supports panning and zooming. Posters with multiple pages show a list. Phones show one page at a time in the page strip (MOB-001), except that a single-page poster omits the strip.
    - Slides offer Present, with the play icon and a menu that includes presenter view. Articles and posters offer Read, with the book icon. That view lays pages out vertically for reading with pan and zoom. Its fixed zoom pill offers fit, zoom out and zoom in, fades after 2.5 seconds of inactivity, and reappears on pointer movement, focus, or zoom changes. Bare `+`, `=`, `-`, `0`, Ctrl/Cmd + wheel, and Ctrl/Cmd + `=`, `-`, `0` change the reading zoom; the modified shortcuts prevent browser page zoom. Presenter view applies only to slides.
    - Presenter notes, the notes toggle, the Animation tab, and the Skip Slide, Planned Time, and Total Planned Time settings appear for slides.
    - All kinds export through the same formats and menu order, starting with PDF.
  - Test: Unit tests cover the three types, default and invalid values, page-setting use, size-only slide decks, `type-not-set` and `type-unused-feature`, the `paginate` default, a single edit when switching kind, and `koma new --type`. E2E checks list labels, Present and Read, notes and animation, scrolling to edit an article's next page, the absence of list and strip for one-page posters, that Properties’ Document tab opens with Theme and omits the Type switch, that a Source edit changes the kind with Undo and Redo, and that Create New offers the kind choices.
- **PAGE-004 (agreed)** A theme can hold `--koma-*` values for each kind of page (PAGE-003), and pages take a default layout by their kind. The values are chosen by the kind, not the size.

  **How to write**

  In the theme's CSS, write the `--koma-*` values for text size, padding and spacing for each kind: for example, smaller body text and paper-style margins for documents, and sizes read from afar for posters. A theme of your own can write per-kind values by the same contract (THM-001).

  **Details**

  - A theme with no values for a kind uses its slide values. The built-in themes (Default, Talk, Report) hold values for all three kinds.
  - The same theme name is used for every kind. Changing the kind keeps the theme; only the theme's values for the kind change.
  - A poster is read from one to two metres: printed on A0, its body text is at least 24 pt (48 px, 36 pt, in the built-in themes) and its title about three times that. Themes multiply their title sizes by `--koma-title-scale` (1 for slides and documents, 1.75 for posters).
  - The default layout: when neither the page nor the document writes `layout`, slides take `content`, as before; documents and posters take `blank` (no frames; what the page holds flows from the top inside the page's padding, LANG-008). A page that uses frames such as `[title:]` writes `layout:`. An added page takes the layout of the page before it.
  - Vertical spacing on documents and posters is set as on paper: it follows the text's size and leading and how blocks relate, and it is fixed by the kind's values, never closed up or opened out to fill a box (LYT-017). From tightest to widest: a paragraph or a list right under a local heading (`--koma-local-heading-gap`, 0.125em in the built-in values); items of a list and the pairs of a definition list (`--koma-item-gap`, 0.25em, half that between the items of a nested list, LYT-005, LANG-030); paragraphs, and a paragraph and a list (`--koma-paragraph-gap`, 0.5em); the space around a display block (a table, figure, display math, code, quotation, diagram or grid), after a heading too (`--koma-block-gap`, 12 px on documents and 40 px on posters); and the space above a local heading after a block (1.35em). Each em is the text's own, so the spacing follows the text size of a box. A theme can set these values for the kind (THM-001); a document's `css:` and an element's `style` override them. Slides keep their own spacing, which fitting closes up (LANG-017, LYT-017).

  - Test: Unit and E2E tests check, on documents and posters, the spacing order in computed pixels, that a taller or shorter box changes no gap and gets no `data-fit-gap`, that a document's and an element's values override the kind's, and that the box editor draws the same spacing (LYT-005).
  - Test: Unit tests cover defaults by kind and adding a page to an article. E2E checks that article body text is smaller than slide body text, even at 16:9, and that an A4 slide keeps slide defaults. On A0 posters, all three built-in themes use body text of at least 32 px (24 pt) and titles of 2.5 to 3.5 times body size.
- **PAGE-005 (agreed)** PDF export preserves the physical dimensions of paper sizes, such as `A4` or `1189mm x 841mm`, regardless of kind. A4 renders at 210 × 297 mm. A size expressed as a screen ratio or in pixels retains its aspect ratio (EXP-001).
- **PAGE-006 (retired, legacy format)** The former format used `---` for manual article page breaks. Automatic pagination has its own specification.
- **PAGE-007 (agreed)** An unreadable `size` is drawn as the default `16:9` and reported as a problem of the document settings.

  **How to write**

  Write a value of PAGE-001 in `size`.

  **Details**

  - An unreadable one (such as `size: huge`) is treated as in FMT-002.
- **PAGE-008 (agreed)** Page edge lines draw a line such as a band along the bottom of the page without a background image (`linear-gradient` and the like cannot be exported to PowerPoint).

  **How to write**

  A page takes `border`, the per-side `border-top`, `border-right`, `border-bottom` and `border-left`, and their `-width`, `-color` and `-style` (also `border-width`, `border-color` and `border-style`). `page { border-bottom: 8px solid #2d287f; }` in the document's or theme's CSS applies to every page, `page.class { … }` to pages of that class, `@layout content { page { … } }` to pages of that layout (LANG-026), and `style:` in page settings (`---`) to that page only (`style: "border-bottom: 8px solid #2d287f"`).

  **Details**

  - A page's `style:` takes only the line declarations above. Other declarations (such as `color`) have no effect, keep their source as written, and are reported as `bad-value` (warning). A page's other looks are decided by the document's CSS and the page's `class` (LANG-020). `style:` in document settings (`===`) is `setting-out-of-scope`.
  - Layering: by the ordinary CSS cascade, every page in the document's and theme's CSS, then the layout (one class heavier), then the page's own `style:` (strongest). Each declaration layers on its own, so a layout can change only the colour.
  - Drawing: the line is drawn inside the page, along its edge, below what is on the page. The page's size, padding, the flow's area, and the positions of frames and elements do not change with the line (the line may overlap content). HTML, PDF and images are as the browser draws.

  - PowerPoint: Draw each solid side as a filled rectangle of the line's thickness, just inside the page edge and behind the content. Match HTML, PDF, and image output. Before export, report and reject non-solid borders such as dashed, dotted, or double borders using `pptx-limit`, as for element borders (LANG-004).
  - GUI: FP-022 defines the Properties panel controls.
  - Test: Unit tests cover reading and diagnosing page `style:`, precedence from document to layout to page, the CSS drawing layer, and the PowerPoint rectangles' positions and sizes. E2E checks inset lines, stable slot positions, the page and layout override, and the rectangles in a successful PowerPoint export.
