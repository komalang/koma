# THM: Themes

These requirements are agreed. A theme decides how the slides look and where each layout places its parts; it is part of the Koma language, which `koma` and KomaDocs draw alike. KomaDocs' own appearance is in its design system.

## Themes, layouts, and starters

A theme packages appearance and reusable layouts. Select one layout per page. Document-specific placement and styling belong to the document. A layout change retains text, images, and unknown syntax and reports elements that cannot be placed.

A `.koma` starter includes a theme reference, content, assets, and page arrangement. A new document is independent of its starter. Reproducibility uses the intended theme version and required assets through [theme freezing](../adr/koma-theme-snapshots.md). Theme distribution and additional permissions have their own scope.

Parse and preserve original source and element order independently of theme availability. Resolve declarative layout rectangles consistently for app, CLI, and export, reporting missing inputs. Invalidate layout and render caches after theme or layout changes. Explicit `x`, `y`, `w`, and `h` take precedence over defaults. Theme copying, editing, pinning, and any HTML decorations keep their verification boundaries.

### Canonical theme documents

<!-- spec:theme-documents -->
A theme is edited as an ordinary `.koma` document, `theme.koma`. Opened in the editor, its frames can be edited on the canvas as samples of the layouts. Each sample page's `layout: name` setting stands for that layout, and the sample elements on it with a position and size define its frames (THM-011). Custom tags are declared in the document YAML's `tags`, never implied by sample elements. Sample text is for previewing the theme and is never copied into documents that use it. Even when a frame of the same name as a tag is chosen by default, a tag's kind and its slot are different ideas, and the document's text, images and explicit coordinates are kept. Invalid, duplicated or unsupported names or coordinates keep their source and are reported. A theme may define the default placement of `cover`, `section`, `content` and `blank` too.

No YAML key is required to mark a document as a theme. It is opened and edited like any `.koma`, and its definitions are checked when it is chosen as a theme with `theme:` or in the app. By convention the theme's source is `theme.koma`; when a document meant as slides is chosen and lacks the layout definitions it needs, this is reported rather than guessed. A CSS-only theme needs no pages.

The `css:` in a theme document's document settings (LANG-002: written CSS and CSS files in the theme's folder) is applied as the theme. Assets and CSS files are kept as paths relative to the theme document, and go through the same safe reading and scoping. A document selects a custom theme with a reference such as `theme: ./themes/editorial/theme.koma`. A theme folder can be pointed to as well, but two sources are never mixed. Elements on a layout page that are not frames become that layout's decoration (THM-016). Unsupported per-page CSS is reported, never mistaken as drawn.

Page styles are defined by `page.class` in the theme document's or the document's `css:`. A theme may give their display names in its document settings' `pageStyles` as class name: display name (`pageStyles: { dark: Dark background }`). Class names start with a lower-case letter followed by lower-case letters, digits and hyphens; display names are non-empty strings; anything else keeps its source and is reported. A class without a display name shows its class name. Display names of layouts are written the same way in `layoutNames`.

A theme `.koma` and a `.koma` template for documents, with content and pages, serve different purposes; making a document never changes the template. The command line can copy an official theme, or a local `theme.koma` with the images it needs, into a new folder for editing; the original theme and the document's reference are not changed, and the shared checks refuse missing files and unconfirmed fonts ([editing copies](../adr/koma-theme-snapshots.md#duplicate-an-editable-theme) records the boundary). The web menu and palette can make an editing copy too. A `theme.koma` being edited is copied with its unsaved text, and the document is never switched automatically. The theme version of a saved document can be pinned explicitly in the web app, the VS Code GUI and the command line; the limits are in [the record of pinning](../adr/koma-theme-snapshots.md). There is no dedicated way to create a new theme without a file name, and no GUI for managing themes. Existing `theme.css` and `theme.json` folders are not this `.koma` document format.
<!-- /spec:theme-documents -->

- **THM-011 (agreed)** A theme's layout frames are defined by sample elements placed in the theme document.

  **How to write**

  On a layout page of `theme.koma` (a page whose settings have `layout:`), place elements with positions and sizes (`x`, `y`, `w`, `h`, in `%` or `px`). Each element is, as it stands, the definition of the frame of its name. `[title x=6% y=11% w=88% h=9%: sample]` is the `title` frame; `[box slot=left x=… : …]` is the `left` frame.

  **Details**

  - Only elements placed in frames by name (built-in tags with a default frame, custom tags declared in the document YAML, and elements with `slot=`) name a frame. A `box` without `slot`, flowing elements such as figures and tables, and unknown elements define no frame.
  - The footer frame: on every layout, the footer stands with the footnotes in the footer band below the body (THM-024), at the frame's left edge and width; it grows upward with its content as the band does. An element whose document writes `y` or `h` is placed as written.
  - When two elements define the same frame, the first is used and the second is reported as `theme-slot-duplicate`. A naming element with no position or size, a unit other than `%` or `px`, a size of 0 or less, or the same attribute written twice is not a frame definition, and is reported in the source panel as `theme-slot-no-geometry` (“Give the theme's frame a position and a size”). The source is not rewritten.
  - Frames without a definition use the built-in default positions. Sample text is not copied into documents. Frames are ordered as in the sample, and new pages write frames in that order.
  - Vertical order: on a layout whose theme CSS writes a grid on `page-body`, the sample's vertical position is the value the grid is made from, and the grid decides where the frame is drawn (THM-023). The sample frames remain for the horizontal position and width, for the position on layouts without a grid, and as the way to edit the sample on the canvas.
  - Page edge lines: `page { border-bottom: … }` and `@layout name { page { … } }` in the theme's CSS draw a line at the edge of every page or of a layout's pages (PAGE-008). The line is drawn inside the page and moves neither frames nor the bands. PowerPoint looks the same.
  - The padding: `page { padding }` and `@layout name { page { padding-… } }` in the theme's CSS decide the room around the page's header, body and footer bands on that layout's pages, and so the flow's area, which fills the body (LANG-008, THM-023). They move no frame placed by its sample's `x` and `y`. The built-in themes (`default`, `talk`, `report`) align left and right with the body frame's sides (5%, 7%, 3.5%); on each layout with a grid they write its first frame's top as the top padding (THM-023). Elsewhere the top stays the page kind's default and the bottom is the page number's margin, with the footer band keeping the rest of the kind's bottom padding (THM-024), and the flow starts at the body's top left.

  - PowerPoint: Write the text in this box in lowercase (`anchor="b"`).
  - Principle: 1 (standard first) / 4 (one method for one thing). The vertical alignment of the frames is determined by the theme's CSS grid (THM-023), and the sample has the original position, width, and grid values.
- **THM-023 (agreed)** Every page is a header, a body and a footer stacked inside the page's padding; a theme lays out a layout's frames with the CSS grid it writes on `page-body`, and the body's rows measure the body.

  It replaces a grid written on `page` that measured the whole page (the page band decision).

  **How to write**

  In the theme's CSS, for each layout:

  ```css
  @layout content {
    page-body { grid-template-rows: minmax(43px, auto) 11px minmax(97px, auto) minmax(65px, auto) 65px minmax(0, 1fr); }
    label { grid-row: 1; }
    title { grid-row: 3; }
    subtitle { grid-row: 4; }
    main { grid-row: 6; }
  }
  ```

  `page-header`, `page-body` and `page-footer` name the three bands of the page, as `page-number` names its number (LANG-026). They take neither ID nor class and are allowed inside `@layout name { … }`.

  **Details**

  - Structure: the page (`page`) keeps its size, its padding and the origin of `x` and `y`. Inside its padding stand, one under the next, the header (`auto`; with nothing in it, 0 high), the body (`minmax(0, 1fr)`) and the footer (`auto`, up to its `max-height`, THM-024). The three bands are drawn on every page of every document type (slide, article, poster) and every layout; an empty one takes no room, so nothing switches on what the page holds.
  - Drawn as: `<section class="slide">` (the page) holds `.koma-page-header`, `.koma-page-body` and `.koma-page-footer` as its grid rows (Koma writes `display: grid; grid-template-rows: auto minmax(0, 1fr) auto` and the padding on the page itself). The page's decorations (THM-016) and its edge line (PAGE-008) stay on their own layers over the whole page.
  - Header: kept for the deck's running head, nothing written on a page; nothing is drawn in it yet, so it is 0 high. The deck's logo keeps its corner place over the page (LANG-025). `[label:]` is a slot of the body, not the header.
  - Body: the frames of the layout (`label`, `title`, `subtitle`, `main`, cover fields, custom frames) are the body's direct children. The body is always a CSS grid, one `minmax(0, 1fr)` row and column unless the theme writes its own; authors never write its `display`. The page's flow (LANG-008), what the page holds without `x` or `y`, is drawn in `.koma-page-flow`, a direct child of the body that fills the body's whole area and adds nothing to the height of its rows. Continuous text on articles and blank layouts therefore starts at the body's top and ends at the footer's top.
  - Frames in the grid: the frames the theme gives a `grid-row` that the document writes neither `y` nor `h` for. A frame the document writes `y` or `h` for is placed as written, from the page's origin (out of the grid), and moves no other frame; the theme's `grid-row` does not apply to it.
  - Placed elements: an element with `x` or `y` is placed from the page's top left corner, never the body's, whatever band its source belongs to (LANG-008). The bands are not containing blocks; the page is.
  - A frame is as tall as its row. A `minmax(least, auto)` row takes its least height even with little in it and grows with more; an `auto` row is 0 when its frame is not written.
  - Declarations that apply in a theme's CSS: on `page-body`, `grid-template-rows`, `grid-template-columns`, `row-gap`, `column-gap` and `gap`; on `page-header`, `min-height` and `max-height`; on `page-footer`, `min-height`, `max-height`, `row-gap`, `column-gap` and `gap` (THM-024); on a frame, `grid-row`, `grid-column`, `align-self`, `justify-self`, `margin-block-start`, `margin-block-end` (and `margin-top`, `margin-bottom`), `min-height`, `max-height`. `page-header` and `page-footer` also take looks: `color`, `background`, `border`, `padding`, `font-size`, `font-weight`, `font-style`, `font-family`, `line-height`, `letter-spacing`, `text-align` and `opacity`, with their longhands, so a theme can draw a rule line over the footer. Custom properties apply to every band. Anything else on a band, such as `transform` and `translate`, which move only the drawing, or a look on `page-body`, is said where it is written and left out; the rest of the rule applies. Looks of the body stay on `page`, its decorations and its frames.
  - A `%` in `grid-template-rows` is of the body's height, as in CSS for the grid container; a `%` margin is of the width. The official themes write rows in px of a 1080 px page (scaled with the page) and cut them to a 64th of a pixel as the samples' positions are. A row that only skipped the page's top margin or reserved the footer is not written: the padding and the footer are their own. Each layout with a grid writes its first frame's top as its top padding (`@layout content { page { padding-top: … } }`) and, when its last frame does not end at the body's bottom, the room under it as the footer band's `min-height`, so frames stand where their samples are while the footer is short.
  - Horizontal position and width come from the sample frame (`x`, `w` of THM-011), measured from the page's left edge as before; Koma subtracts the page's left padding when it places the frame in the body.
  - Content pages: label, title and subtitle from the body's top, then `main` in the last `minmax(0, 1fr)` row. A two-line title pushes the subtitle and the main frame's top down; the main frame's bottom is the body's bottom. The title grows to three lines and is then fitted (LYT-017). An unwritten label or subtitle keeps its least height, so pages of one layout start their main frame at one place when the title is one line and the header is the same.
  - Section openers: rows `1fr auto auto fixed`, all in the body. The title keeps its bottom and grows upward with more lines, the label right above it; the subtitle stands in the last row.
  - Covers: title and subtitle from the body's top; authors, affiliations and date from the body's bottom in `auto` rows, so an unwritten one takes no room and the gap before it does not remain either.
  - Migration: a `display`, `grid-template-rows`, `grid-template-columns`, `row-gap` or other grid declaration written on `page` is reported as `legacy-page-grid` (warning) at its rule and left out; the rest of the rule applies. `koma format --write` on a `.koma` document or `theme.koma` writes each such grid in its own CSS for the body, so its frames stay where they were drawn: a leading fixed row that holds no frame becomes the layout's top padding, a closing fixed row that holds no frame becomes the footer band's `min-height`, a closing row that holds frames ends at the body's bottom, a `%` of the page is written as that share of the page's height (`var(--page-height)`), and the frames' `grid-row` numbers follow their rows. The official themes are written this way. A grid in a CSS file the document names is reported but not rewritten. `legacy-page-grid` is removed in 0.2.0.
  - Stacking frames (`stacks:`) are retired without compatibility fallback or migration notes.
  - Canvas, page list, presenting, HTML, PDF, images and PowerPoint draw the same. Moving a grid frame on the canvas writes `x` and `y` from the page's origin, which takes it out of the grid.

  - PowerPoint: The bands are not shapes. Each frame, the footer, the footnotes and the page number are written at the position and size they were drawn, measured from the page's top left corner, as before.
  - Test: Unit (`page-body`, `page-header` and `page-footer` selectors and their declarations; `legacy-page-grid` and its `koma format --write` migration; declarations that only move the drawing do not apply), e2e (Default, Talk and Report covers, section openers, content and outline pages within 1 px of the agreed THM-023 positions with an empty header and a one-line footer; a two-line title lowers the subtitle and the main frame's top while its bottom stays on the footer's top; unwritten cover fields take no room; an empty header is 0 high; `x` and `y` elements keep the page's origin; PowerPoint positions match the canvas).
  - Principle: 1 (standard first) / 2 (solve the general case) / 4 (one way to set a value) / 6 (name the concept directly). A CSS grid on the box it divides keeps CSS's meaning of `%` and rows, as head, body and foot do in LaTeX, Word and Typst; one structure serves every document type and layout instead of a full-page grid with padding and footer rows; the grid has one place, `page-body`, with a reported migration from `page`; `page-header`, `page-body` and `page-footer` follow `page-number` and stay apart from the `[footer:]` element and the `[main:]` slot.
- **THM-024 (agreed)** The footer band holds the footer, the footnotes and the page number; as it grows, the body above it shrinks, and the two never overlap.

  It replaces a footer band in the last row of the layout's grid that left the body's bottom in place (the page band decision).

  **How to write**

  As before (`[footer: …]`, `[^1]`). The theme may cap the band with `page-footer { max-height: … }`, keep room for it with `min-height`, and draw it with looks such as `border-top` (THM-023).

  **Details**

  - In the band, the footer and the page's footnotes stand in one column, one under the next (`row-gap`, 0.5em by default), aligned to the band's foot; the page number stands to their right on the line of the last one, the page number's margin (`--koma-counter-margin`, 3% of the page's height) from the page's right edge. The band reaches right to that margin, past the page's right padding, where the page number has always stood. The column's left edge and width are the footer frame's (THM-011); footnotes with no footer start where the default footer frame does, 5% from the page's left edge, and reach the page number.
  - Drawn as: `.koma-page-footer` holds `.koma-footer-group` (the `[footer:]` element and `.slot[data-slot="references"]`) and `.page-counter`. A page with neither footer, footnotes nor page number has an empty band, 0 high.
  - Room: the band is at least its `min-height` tall, its content aligned to its foot. Where the page's CSS writes no bottom padding, the page's bottom padding is the page number's margin and the band's `min-height` is the rest of the page kind's bottom padding, so the page number stays at its corner and the body ends where the page kind's padding does while the footer is short. A page rule that writes its bottom padding sets that margin itself, and the band then keeps no room of its own.
  - Growth: the band takes the height of its content up to its `max-height` (a `%` is of the page's height inside its padding; one third when the theme writes none). The body takes what is left, so the main frame's bottom moves up by what the band gains, and frames in the body are fitted in their new size (LYT-017). Past its `max-height` the band's text is made smaller (to half), and what still does not fit is reported as `overflow`.
  - One line: on a slide page, footnotes that take two or more lines but fit on one at 0.72 of their size or more are made smaller to the largest size that keeps them on one line. Made smaller only for that, they are not reported as `text-shrunk`. Footnotes that need two lines even at 0.72 keep their size while the band holds them. An article's or a poster's footnotes are never made smaller for this.
  - Order: the header and the footer are measured first, then the body, so fitting never runs in a loop.
  - The same band serves every layout and document type, with or without a grid in the body; there is no separate placement for pages without a footer or without a grid. A footer the document writes `y` or `h` for is placed as written from the page's origin; its footnotes stay in the band.

  - PowerPoint: The footer, the footnotes and the page number are separate text frames at the positions they were drawn, with the fitted sizes.
  - Test: Unit (band content and order with and without `[footer:]`, with and without a grid, `max-height` default and theme value; slide footnotes on one line keep their size, fit on one line at the largest share from 0.72, keep their size on two lines, are not `text-shrunk`, and article and poster footnotes are left alone), e2e (on pages with a footer and two to six lines of footnotes, the last line sits on the page number's line, the main frame's bottom moves up by the band's growth without overlap, the band fits its text past its `max-height`, PDF and PowerPoint positions match the canvas).
  - Principle: 2 (solve the general case) / 3 (make conditions visible) / 5 (one sentence across outputs). One band below the body replaces the grid's last row, the fixed placement for pages without a grid and the separate page-number corner; its height follows what the page writes, and the same rule holds on the canvas, PDF, HTML and PowerPoint.
- **THM-016 (agreed)** A layout's decorations are elements on a layout page of the theme document that name no frame.

  **How to write**

  On a layout page of `theme.koma`, place a `box`, `shape`, line, figure or the like with neither `slot` nor a frame name. There is no special notation. On every page using that layout, they are drawn at the written position and size, behind the page's edge lines (PAGE-008) and its content.

  **Details**

  - They cannot be selected or moved from a document, and do not appear in the document's source panel. To change them, edit the theme. When the theme document itself is open, decorations are ordinary elements to edit. Speaker notes are never decorations.
  - Whether covers and section openers have them depends on whether the theme places decorations on that layout's page.
  - The canvas, page list, presenting, HTML, PDF and images draw them alike.

  - PowerPoint: Write the layout as a graphic on the layout slide layout (`slideLayoutN.xml`, the name is the name of the layout), and show that layout slide from there. Do not write on the slide in layers.
  - Test: Unit (reads the theme, collects decorations for each layout, excluding frames and notes. Only the pages of that layout have decorations and do not have the theme document), e2e (draws only behind the content on the pages of that layout, cannot be selected, and does not appear in the source field. Also drawn on presentations and HTML. There are graphics in the PowerPoint slide layout, and they are not written on the slides).
  - Principle: 1 (Standard first). Decorations do not have a dedicated writing method; they should be written using the same elements as the materials (`box`, `shape`, lines, diagrams).
- **THM-001 (agreed)** A theme decides the look of the slides and the default placement of the layouts.
  - Theme CSS uses Koma selectors such as `theorem#result.important` and `page { … }`. Declare shared custom properties on the page and use the public theme tokens listed in THM-022.

  **How to write**

  Choose it with `theme:` in the document settings (THM-003). Positions and sizes written in the document take precedence over the theme's defaults.

  **Details**

  - **What is published**: The public styling surface comprises tag, ID and class selectors for elements, Markdown component selectors (LANG-038), ordinary CSS declarations, and the variables listed in THM-022.
  - **Official themes**: default, talk and report. A theme (look and layouts) is kept apart from templates for a document's structure.
  - **Math face**: the document YAML of theme.koma may set `mathFont: fira`, `mathFont: stix2` or `mathFont: newcm` (New Computer Modern Math). Without it, Fira; an unknown value is reported. Within a theme, inline and display math use the same face. The official themes use newcm for default, and Fira for talk and report. `--math-font: fira|stix2|newcm` in an element's `style` draws only the math inside that element in a face other than the theme's (RND-003). Math is drawn to suit the kind of face of the text it sits in; only words in `\text{…}` follow the surrounding weight (RND-003). Surrounding bold or italic adds no formatting to math. In every theme, bold and italic written explicitly in TeX are kept. The math data, licences, size and checks are recorded in [the math boundary](../adr/math-renderer.md).
  - **Text faces**: the local Noto assets are used for the default sans and code, and for serif when named. Licences, coverage, weight matching and the boundary of output are recorded in [text faces](../adr/text-fonts.md). Choosing an element's role is FP-004.
  - **Colours** (common to the three official themes): each theme writes on `page` the primary colour `--koma-primary`, the text on it `--koma-on-primary`, the secondary role `--koma-secondary` and its text colour `--koma-on-secondary` (THM-026, THM-027), the line `--koma-line`, the body colour, the tint background derived by THM-028, the figure caption colour `--koma-caption-color` (the body colour), and the footnote colour `--koma-footnote-color` and muted colour `--koma-muted` (both ink-2). `label` and `box.citation`, footnotes, footers and muted text use the same weak text colour (ink-2); figure captions, table captions and table notes (TBL-007) the body colour; `page-number` a lighter grey; and an ordinary page's `subtitle` the primary colour. ink-2, the page-number grey and the soft ground are made from the primary's hue with default's saturation and default's contrast on white (ink-2 about 6:1, the page number about 3.4:1, the soft ground about 1.09:1). Body text and ink-2 reach 4.5:1 or more on the ground and the soft ground, and text on the primary colour 4.5:1 or more.
    - default: body `#16161d`, ink-2 `#5f626f`, page number `#888b98`, soft ground `#f4f5f9`, primary `#24557a`.
    - talk: body `#17212d` (16.3:1 on white), ink-2 `#576564` (6.1:1), page number `#7d8f8d` (3.4:1), soft ground `#eff6f6`, primary `#0f6b63` (white text 6.4:1).
    - report: body `#17212d` (16.3:1), ink-2 `#5c646c` (6.0:1), page number `#858d95` (3.4:1), soft ground `#f3f5f8`, primary `#3b4754` (white text 9.5:1).
    - One grey for weak text: label, `box.citation`, footnotes, footers and muted text (`.muted`) are all ink-2. Only the page number stays a lighter grey. The default of themes that are not built in (`slide.css`) is one colour too (`#595959`), and `--koma-muted` points to `--koma-footnote-color`.
    - Figure captions, table captions and table notes take the body colour. Grey is left only to footnotes, footers, page numbers and labels. The three official themes set `--koma-caption-color` to the body colour, and table notes use `--koma-caption-color` (or else the surrounding text colour). HTML, PDF and PowerPoint agree.
  - **Sizes follow the frame**: the body size is written in `--koma-font-size` (which the page kinds of PAGE-004 may change), figure captions are `figure { font-size: 0.7em }`, `box.citation` is `0.7em`, and tables write no size and inherit from the frame. So that a `font-size` on a box reaches the figure captions, sources and tables inside, none of these has a fixed px size.
  - **Space between list items**: each theme writes on `page` a wide value `--koma-item-gap: 0.8em` and a narrow value `--koma-item-gap-min: 0.35em` (the names `--koma-list-item-gap` and `-min` are not read). Items normally take the wide value, and lists inside an item half of it. When a slide's frame does not fit, the gap narrows continuously to the narrow value before the text gets smaller (LYT-017). When a theme or document sets both to the same value, nothing narrows. Documents and posters take their kind's fixed value instead, 0.25em, which never narrows (PAGE-004). Being in em, they follow the text size of the frame or box. The table of contents layout `outline` takes no space from line height; the body's wide value is default 1.05em, talk 0.67em, report 1.03em (the narrow value stays 0.35em, narrowing when it does not fit).
  - **label**: the default weight is 400 (regular). A label is a small note above the title; in regular weight and the weak text colour, it does not compete with the (bold) title. Being regular, part of it can be bold, as in `**Study I**  multi-qubit control`. No letter spacing is added. The three official themes keep 400 for the labels of ordinary pages and the cover, and make only a section opener's label a chapter heading, 700 in the primary colour (THM-014).
  - **Page number and footer**: the page number's default colour is the same grey as the label at the top left. A theme can set its colour with `page-number { … }` (LANG-020). A page's `footer` defaults to the same weak text colour as footnotes (`--koma-footnote-color`). Both stand in the footer band (THM-024), which a theme selects as `page-footer { … }`; the header and the body are `page-header` and `page-body` (THM-023).
  - **Default line breaking and typesetting** (a theme or the document's `css:` can change them with bare selectors such as `page`, `box`, `table` and `callout`; table captions are selected as `caption` and figure captions as `figcaption`, as in HTML, with no ID or class; the default rules have no specificity):
    - Between paragraphs: in slide bodies and boxes, paragraph, list and definition-list boundaries use the same proportional gap and automatic fitting as list items, using `--koma-item-gap` and `--koma-item-gap-min` (LYT-017). Documents, posters, captions, table notes, footnotes, and presenter notes use 0.5em between paragraphs, wider than a document's or a poster's list items (PAGE-004). Keep the first and last edges clear. Authors may set adjacent-part CSS or explicit `--koma-paragraph-gap`. Nested list spacing follows LYT-005. Display math, code, tables, quotations, diagrams, figures and grids take the block gap above and below, which closes up with the item gap (LANG-017); elements in a flow use the flow gap (LANG-023). Editor blank lines and HTML, PDF, and PowerPoint spacing agree.
    - Between caption text and the image or table edge, use 28 px by default, 12 px on articles, and 40 px on posters. Themes and documents can set `figcaption { margin-block-start: … }` and `caption { margin-block-end: … }`. Table notes sit at 75% of this gap below the table.
    - Text is broken so that the last line is not left with one word or character (`text-wrap: pretty`). Titles and subtitles are broken into lines of even length (`balance`).
    - When the document's language is Japanese (`lang: ja`), text breaks at phrase boundaries, table cells included (`word-break: auto-phrase`). But frames, elements and captions whose inner width is less than 8 characters of their text break anywhere (an extra line is better than a word cut in the middle).
    - Where the browser has no `auto-phrase` (as in the macOS app's WebKit view), the drawn text of a Japanese page gets a `<wbr>` at each phrase boundary from BudouX, the model Chromium's own phrase breaking uses, and those elements break only there (`word-break: keep-all; overflow-wrap: anywhere`, with no specificity). It is fetched on first need, kept for offline use, and never loaded where the browser breaks phrases itself; the pages are fitted again once it arrives. Math, code, preformatted text, drawings, editors and URLs get no breaks, nor does a place before a closing mark or after an opening one, and narrow blocks keep breaking anywhere. A middle dot (`・`) joining Japanese words may end a line but never start one, and the one character right after it stays with its word (大離調・|強駆動で, not 大離調・強|駆動で); letters and digits around it (A・B, 1・2) stay together. The source, tidying, the editor and copied text are unchanged. In the fallback, inline formula runs keep their joined text together as one inline block to prevent WebKit from drawing neighbouring text twice.
    - Tables break only words longer than the column, anywhere (`overflow-wrap: anywhere`, on the table elements).
    - When the last line of a Japanese paragraph (paragraphs and list items of frames and elements in a `lang: ja` document) has two characters or fewer, the paragraph is drawn again narrower by 1 em at a time, up to 3 em, and the width that leaves at least three characters on the last line without adding a line is used. If none fits, the original width stays.
    - In paragraphs with kana or kanji, a line never breaks after a hyphen inside a Latin word (such as `heavy-hex`) (when drawing, a U+2060 goes after the hyphen; the source and tidying are unchanged).
    - Inline math stays on the line of the opening bracket right before it, and of the closing bracket or punctuation right after it (`（`, `）`, `、`, `。` and so on). Without an opening bracket, the one phrase right before it (a word and the kana after it, with any space or U+00A0 between; for example 約 in 「約 $1.57\Delta$」) stays on the math's line.
    - A space between a number and a unit (`GHz`, `ns`, `dB`, `mK`, `%` and so on; the list is in one place in the code) is drawn as a non-breaking space. The source and tidying are unchanged. A U+00A0 written stays.
    - Full-width brackets at the ends of lines on Japanese pages have their space trimmed in the three official themes (`text-spacing-trim: trim-both`, THM-020).
    - HTML, PDF, images and editing break lines the same way.

    - Test: e2e (The color of the label, footnote, and footer is the same as ink-2 in 3 themes, even if the document's `css:` is not available, the footnotes are ink-2, the figure descriptions, table captions, and table notes are the color of the main text, the page numbers are light gray, and the default `--koma-muted` is the color of the footnotes. The run of PowerPoint is also the same color).
    - Test: Unit (write a group of 3 themes with the same value, meet the contrast, write borders, do not write px in the figure description and source), e2e (figure description and source that follow the color and size of the box of talk and report).
    - Test: Unit tests check two renamed spacing values in all three official themes and that the outline body uses list-item spacing without setting line-height. Browser tests check LYT-017 fitting and unchanged table-of-contents item spacing.
    - PowerPoint: Preserve weight. A 400-weight run is regular.
    - Test: e2e (with 3 themes, even without the document `css:`, the label for the regular pages and cover is 400, and the separator page is 700. The run of PowerPoint is the same).
    - Test: e2e (with 3 themes, the label for the normal page and cover is 400, the label for the divider page is 700, the bold text inside the label is 700, the run of the PowerPoint label is not bold, and the bold text and the label of the divider page are bold).
    - Test: Unit (empty lines being edited separate paragraphs and elements), e2e (paragraphs are proportional to font size and elements are not, PowerPoint's `spcBef`).
    - Test: e2e (the space between the figure and the table is 1920 pixels wide with 28 px ±2, and the `css:` of the material's `caption` and `figcaption` are effective for explanation).
    - PowerPoint: PowerPoint wraps the text itself. Export numeric unit joins as no-break spaces.
  - Test: Individual and browser (overwriting by the default color and theme of the page number, corresponding output path. The last 1 character of Japanese should not be left, narrow frame and 8 character threshold, phrase breaks drawn where `auto-phrase` is missing, sentence of the table cell, alignment of the title line, equations and punctuation marks in the row and the sentence immediately before it, numbers and units, overwriting by the theme and material's CSS).
  - Principle: 4 (one method for one thing). The way to change the appearance should be limited to selectors and normal CSS declarations, and only the public variables THM-022.

  Principle: 1 (standard first). Use CSS variables, including `--koma-*` chart-series variables with the Okabe–Ito palette as their default (THM-026).

- **THM-022 (agreed)** The CSS variables a theme or a document may set are the public ones listed here; every other look is written as ordinary CSS.

  **How to write**

  Public variables go on `page` (and its `@layout`): `page { --koma-primary: #24557a; --koma-item-gap: 0.8em; }`. Anything else is a selector and ordinary declarations: `box.tint { padding: 0.75em 1em; border-radius: 12px; }`, `figcaption { margin-block-start: 28px; }`, `th { background: #f4f5f9; }`.

  **Details**

  - Public variables can be set in theme and document CSS.

    | Variable | Meaning | Related rule |
    | --- | --- | --- |
    | `--koma-primary`, `--koma-on-primary` | Primary colour and text over it. Koma chooses the text colour when omitted. | THM-001, THM-008 |
    | `--koma-secondary`, `--koma-on-secondary` | Secondary colour and text over it. Koma chooses the text colour when omitted. | THM-001 |
    | `--koma-line` | Lines in `outline`, `bar`, tables, and divisions. | THM-001, THM-008 |
    | `--koma-muted`, `--koma-footnote-color`, `--koma-caption-color` | Muted text, footnotes and footer, and figure captions. | THM-001 |
    | `--koma-chart-1` to `--koma-chart-6` | Chart series colours, independently of the primary and secondary roles. | CHT |
    | `--koma-item-gap`, `--koma-item-gap-min` | Maximum and minimum list spacing used for fitting a slide (LYT-017); a document's or a poster's fixed list spacing (PAGE-004). | THM-001 |
    | `--koma-font-size` | Body font size, which can vary by page kind. | THM-001, PAGE-004 |
    | `--koma-padding-block`, `--koma-padding-inline` | Default page-kind padding. Set page-specific padding with `page { padding }` (LANG-008). | PAGE-004 |
    | `--koma-gap` | Default split gap. | LANG-023 |
    | `--koma-transition-duration` | Duration of a page transition, 400 ms by default. | THM-031 |
    | `--koma-step-duration` | Duration of an element's entrance effect, 250 ms by default. | THM-031 |
    | `--math-font` | Math face within an element, set in its `style`. | THM-001, RND-003 |

  - Unlisted `--koma-*` and `--_koma-*` variables are internal. Their names and meanings can change.
  - Former public variables are ignored. There is no aliasing or `legacy-css-variable` migration. Use the current primary and secondary role pairs, `.mark` for highlights, and `box.tint` or `callout.tint` for tint. Use the relevant CSS declarations for spacing, margins, table appearance, box padding and radius, and title typography. Keep the rules for `--koma-heading-rule-*` (THM-014) and `--koma-ja-text-spacing-trim` (THM-020).
  - Public variables express colour relationships or feed calculations such as fitting and page-kind defaults. Use ordinary CSS declarations for a single component's appearance.

  - Test: Unit tests compare the public variable list with the implementation and ensure former `--slide-*` values are left as authored.
  - Principle: Use ordinary CSS and one authoring mechanism per property. Keep variables for values Koma computes with.
- **THM-002 (agreed)** A theme's original is a `.koma` document, with the fonts and images it needs beside it.

  **How to write**

  Write the theme in `theme.koma` and put its fonts and images in the same folder. How to write a theme document is in the section on themes whose original is a `.koma` document.

  **Details**

  - A folder that uses `theme.css` and the like is treated as another format.
  - No script is run.
  - How far a document can pin the version of the theme it uses is recorded in [the record of pinning](../adr/koma-theme-snapshots.md). There is no mechanism for managing or sharing themes.
  - A theme folder's `layouts/` is not read, in either format. Its files are not used for drawing or checking, cannot be reached from the theme's CSS or a theme document's `css:` (they are reported as unavailable), and are not put into new packages, frozen themes or sharing copies. In a theme frozen earlier, its bytes are kept for checking the freeze but not read or counted toward size limits, and the rest of the theme applies. `koma lint` and `koma check` report a `layouts/` folder in the document's theme folder (for a theme document, its own folder) as `theme-layouts-unused` (a note). The source and the files are not changed.

  - Test: Unit (the HTML, image, and CSS for `layouts/` do not add anything to reading the theme and do not cause any problems, they do not reach from CSS, they also notify about the notes and termination code 0 of `koma lint`, and `layouts/` inside the package, they cannot be taken with you, and the old theme fixed to hold `layouts/` also works as is), e2e (the materials can be displayed the same way with the theme of a folder containing `layouts/`, and the original text and files are preserved).
  - Principle: Reuse the document format for theme source and keep resource paths visible beside it.
- **THM-003 (agreed)** A document points to its theme with `theme:` in the document settings.

  **How to write**

  A built-in theme by name (`theme: default`, `theme: talk`, `theme: report`), a folder beside the document by relative path (`theme: ./themes/my-theme`), a URL by its address. A document without `theme:` is drawn with the default theme, `default`.

  **Details**

  - The default theme is named `default`. The UI shows Default in English and `標準` in Japanese.
  - The app (a new document, choosing a theme) and `koma new` write `default`.
  - A theme at a relative path travels with the document.
  - A theme at a URL is fetched and kept locally (it works offline).

  - App: The name written by (new material, choose a theme) and `koma new` is `default`.
  - Test: Unit (the same theme can be written without `default`, `koma new` is written as `default`, display name of the selection), e2e (display and output of the theme pointed to by the name, display name of the theme of new materials).
  - App: The slides opened with `komadocs serve` do not show until you have finished reading the material and the theme. Even if you reload it, the first thing you see is the slide that depicts the theme of that material, and it does not show another theme or another material for even a moment.
  - App: GitHub materials read the theme documents and CSS in the folder from the commit of that material and apply them to the canvas and thumbnails (GH-003, GH-004). When returning to the version on the device, use the theme documents of that version.
  - Principle: 1 (standard first) / 6 (the name describes the value). The embedded theme uses only the current name.
- **THM-004 (agreed)** A theme's legacy `templates.md` does not provide pages. Report its presence as a theme diagnostic and preserve the file. It supplies neither commands nor canonical documents. Keep canonical `.koma` learning materials, new documents, and normal page creation. Theme CSS, JSON, fonts, and images retain their own readers.
  - Principle: Give themes one canonical source format. A retired file must not change which source is used.
- **THM-005 (agreed)** A theme's CSS is checked when it is loaded, so that other people's themes can be used safely.

  **How to write**

  A theme's CSS is ordinary CSS. The selectors written are confined to the slides, and outside resources are limited to the theme's folder and fonts.

  **Details**

  - Selectors are confined to the slides; the app's own screen cannot be changed.
  - Outside resources (`@import`, outside `url()`) are limited to the theme's folder and fonts.
  - What the check refuses is left out alone, as a browser leaves out a rule it cannot read: a rule with a selector that is not a Koma selector, a nested rule, an at-rule a theme may not use, a declaration that loads from outside the theme's folder, or text the CSS parser cannot read. The rest of the theme applies: its other rules, its layouts and its tags.
  - Each is reported where it is written, as `theme-css` (a warning): at its line in `theme.koma` when the theme document is checked; with its style sheet's name and line, at the `css:` line, for a sheet the theme names; and with the theme's file and line, at the `theme:` line, when a document is checked. `koma lint`, `koma check` with or without `--layout`, and the language server report it (CLI-003, CLI-018); the app lists it with the theme's problems, naming the file and line. An export is refused while one remains, as it is for a document's CSS.
  - Test: Unit (a fictional folder theme with one unsupported selector and one valid custom tag: the rule is reported at its line on every path, the other rules and the tag still apply, and `koma check theme.koma` exits 1).
  - Principle: Keep valid styles grounded in CSS while checking that a shared theme can affect only its own rendering.
- **THM-021 (agreed)** A theme's CSS is drawn in the CSS cascade layer `koma-theme`, so the document's CSS and elements' `style` always win over the theme.

  **How to write**

  Layers are never written by hand. The document's CSS (`css:`), page edge lines in page settings' `style:` (PAGE-008) and elements' `style` (LANG-004) sit outside the layer, so they win whatever the specificity of the theme's rules ([the theme CSS cascade layer](../adr/theme-cascade-layer.md)).

  **Details**

  - In the layer: Koma's built-in slide rules (the base shared by every theme), the CSS of theme documents (official themes, themes in the document's folder, `theme.koma`), rules made from theme data (MST-002, `theme.json`), and the per-page rules made from the theme's `@keyframes`. Inside the layer, specificity and order written decide (base, theme, theme data).
  - Between pieces of document CSS, and between document CSS and elements' `style`, the ordinary CSS cascade holds (`style` wins).
  - `!important`: as CSS defines, `!important` inside the layer beats `!important` outside it. What built-in rules fix with `!important` (measuring table widths, the left-only line of a `bar` box) does not change even with `!important` in the document. `!important` in an element's `style` beats `!important` inside the layer too.
  - Neither a theme's nor a document's CSS may write `@layer` (like other unknown at-rules, it is reported and not applied). Only Koma decides the layer's name and order.
  - The editor, presenting and the presenter view, theme previews, export (PDF, PNG, PowerPoint, HTML, `koma export`), the try-it embeds and the VS Code preview draw alike. While a theme document is open and being edited, its `css:` goes in the layer too. HTML export keeps the layer.

  - Test: Unit tests cover layer wrapping, bundled rules, and separate animation rules. Browser checks verify that lower-specificity document rules and inline style override higher-specificity theme rules in canvas, presenter view, print preparation, HTML, and PowerPoint. Include custom callout and outline overrides.
  - Principle: 4 (one method for one thing). Write the theme's appearance only with CSS (THM-025).

- **THM-025 (agreed)** A theme's look is written in CSS alone; legacy theme data (`tokens`, `boxStyles` with look keys, `elements`) is no longer read or migrated.

  **How to write**

  In `theme.koma`'s `css:`, or `theme.css` for a folder theme. The display names of styles are written like `pageStyles`: `boxStyles: { quote: Quote }` (class name: display name).

  **Details**

  - `boxStyles` that only names classes (`quote: Quote`) is kept.

  - Test: Unit (reading `boxStyles`, which is just the display name, and variables reaching the editing layer).
  - Principle: 4 (one method for one thing). Express appearance directly in CSS and keep the public CSS variable surface defined by THM-001.
- **THM-008 (agreed)** Style classes name appearances for boxes, callouts (LANG-028), and shapes. The theme defines their CSS.

  **How to write**

  Write a class in the tag, as in `[box .tint: …]` or `[callout .card: …]`. Themes support the following choices in this order. Each background supports text contrast of at least 4.5:1.

  | Name | Class | Appearance |
  | --- | --- | --- |
  | None | — | No fill or outline |
  | Outline | `outline` | Rounded corners with a 2 px `--koma-line` border, 1.5 pt in PowerPoint |
  | Card | `card` | White background, shadow and rounded corners |
  | Tint | `tint` | Pale role-colour background and rounded corners |
  | Bar | `bar` | Left line with a pale background derived from it |
  | Fill | `fill` | Rounded `--koma-primary` fill and `--koma-on-primary` text |

  **Details**

  - Explicit element fields take precedence. Apply `border-color`, `border-width`, and `border-style` to all sides of Outline or the left side of Bar. Outline defaults to the theme line or a 22% text-colour mix with the background. Default's line and primary are `#d9dbe5` and `#24557a`, Talk's are `#d8dadf` and `#0f6b63`, and Report's are `#d8dce2` and `#3b4754`. Their primary text is white. Authored `background-color` overrides the style background. Fill defaults to white text, falling back to `#111827` if white lacks 4.5:1 contrast. Authored text colour wins.
  - Visible fill, border or shadow earns padding on a box or callout whether produced by a class or authored style. An unstyled box uses zero padding for alignment with surrounding content. For visible surfaces the defaults are `0.75em` vertically and `1em` horizontally, relative to the box's font size. Use ordinary CSS padding and radius to override them. All official themes use the default padding. Outline and Bar draw their lines inside padding so their appearance does not shift text.
  - Explicit `padding` and side-specific CSS override the applicable defaults (LANG-004). Top and bottom defaults are equal. Avoid adding a final paragraph, list, or nested element's trailing gap inside the box. Flow from the top; callouts are top-aligned like Notion, unless their own `style` explicitly sets `align-content` (LANG-028). The default radius is 12 px and Report uses 6 px. Padding fits within the box width.
  - Tables use four combinable classes, `grid`, `striped`, `accent`, and `row-heads` (TBL-008), shown together in the three official theme examples. Theme completion offers the five visible styles, these table classes, text classes such as `tag`, `sup`, `sub`, `mark` and `underline`, and named theme styles. Source completion identifies theme looks and also offers document CSS classes. Custom classes always remain in source.
  - Shapes accept all six choices. Tint uses the shape's pale colour, Fill its colour and white text, Outline a thick line, Bar a left line and pale fill, and Card white with shadow. The style preserves the shape outline. Figures support Card and Outline only (FP-015).
  - A theme may add a heading band with CSS on a styled box's first heading. The built-in themes leave it unspecified.
  - Use an element's CSS `list-style-type` for a custom marker or numbering. Quoted marker strings such as `"✔ "` and CSS values such as `decimal` apply to immediate list children. Nested lists keep their own values. Editor, presentation and export agree. Invalid unquoted markers and unknown names report `bad-value` without applying. A theme can provide a default.
  - A folder theme can declare additional names in `theme.json` under `boxStyles` and define their CSS in `theme.css`. Show these classes after built-in styles.

    - Test: Unit (the two forms of quotation marks become the same value, `bad-value` for values that cannot be drawn), e2e (the symbol written in the box/callout and the symbol selected in the property panel become the bullet points drawn and the symbol of the line being edited, nested items remain the symbol of the section, and the character of the PowerPoint line header symbol).
  - GUI: Arrange the property panel tiles (FP-011) and the Guide in this order as well.
  - GUI: Even with styles that have inner margins or border lines, the editing box opens to match the position of the text (BOX-001).
  - PowerPoint: The bullet point symbol should be the character of the line-beginning symbol (if it is a number type, it should be a numbered paragraph).
  - Test: Unit (6 types of CSS and tokens, contrast of each official theme, creating the background of `bar` from the color of the lines, bold text of `fill`, writing line break symbols, PowerPoint line break symbols, readability of `boxStyles`), e2e (6 types of tiles for boxes, callouts, and figures, figures `card` and `outline`, color rules, and the editing box aligns with the text).
  - Principle: 6 (the name describes the value) and 4 (one method for one thing). Align the appearance name with the CSS color terms (tint).
- **THM-013 (agreed)** Text faces: the default sans and mono are bundled and used first, and faces named by a document or theme are taken from the computer.

  **How to write**

  Write a face's name in `font-family` in the document's or theme's CSS.

  **Details**

  - The default sans and mono (Noto Sans CJK JP, Noto Sans Mono CJK JP) are bundled with both `koma` and KomaDocs and used first in default drawing, so every computer shows the same look.
  - The serif faces are bundled only with KomaDocs, not with `koma`. A document naming the serif face under `koma` is drawn with it if the computer has it, and otherwise gets the warning below.
  - Faces named by a document or theme are taken from the computer.
  - When a named face is not on the computer, it is not replaced silently: a warning is given (not a failure). Only the first name in each text's list of faces (the one the writer chose) counts; later fallback names and generic families such as `serif`, `sans-serif`, `monospace` and `system-ui` do not. The warning names the face and, when known, the face used instead.
    - `koma check --layout`: a `font-unavailable` warning per page.
    - `koma export`: a `font-unavailable` warning, once per face, in the `--json` findings and on standard error. The output is made, and the exit code is that of a warning.
  - How it is told: once drawing has loaded the faces, a sample string is compared on a canvas with three generic families (monospace, serif, sans-serif); a name that changes none of their widths is “not there”. A face the page declares is judged by its loading state. `document.fonts.check()` answers “there” even for names with no face, so it is not used.

    - App: Notify once for each font (Japanese and English).
  - Test: Unit (fonts not available, fonts available, general names and alternative names are not included, 1 font 1 time, `koma` does not require the serif side), e2e (`koma check --layout` and `koma export`, fonts not available are warned, and fonts bundled with the PC font are not warned. App notice).
  - Principle: Follow CSS font selection and provide a deterministic bundled default.

- **THM-015 (agreed)** The bundled faces have a face per weight, and a weight the face lacks is drawn with the nearest one.

  **How to write**

  Write the weight in `font-weight`. sans has faces at 400, 500 and 700; serif and mono at 400 and 700.

  **Details**

  - Bundled faces: sans (Noto Sans CJK JP) has three, Regular 400, Medium 500 and Bold 700; serif and mono have two, Regular 400 and Bold 700. Medium is Noto CJK's pinned static face, subset and bundled by the same steps as the others ([text faces](../adr/text-fonts.md)). Variable fonts are out of scope.
  - Each weight has its own `@font-face`, and the browser loads only the faces used. A document that does not use Medium gets nothing more.
  - A face counts as missing only for a reason: no face matched, a face ended in error, the font set refused, or the face was still not in after 60 s. A face still loading after 15 s is slow, not missing, and is waited for. A failure is not remembered, so the next view or output asks again. Each fallback names its face and one of four reasons (no face matched, a face in error, refused, or timed out) in the page's `data-text-font-failure` and the web inspector's console.
  - A weight the face lacks is drawn with the nearest face by CSS weight matching. The Medium face covers 500 to 600, so `font-weight: 600` in sans is drawn with Medium (500). In serif and mono, 600 is Bold (700). Built-in looks (page numbers, authors) write their weight as 700.
  - `koma check --layout`: writing a weight a bundled face lacks gives the warning `font-weight-unavailable` (as `"Noto Serif CJK JP" has no 600; drawn at 700`), once per face and weight per page. Weight added by the browser's `bolder` for `strong` inside bold text does not count.
  - HTML and PDF embed only the faces used (Medium only when Medium is used).

  - GUI: The "thickness" of the format can only be selected from the thickness that the font can draw. sans is "standard, medium, bold" (500 is "medium"), serif and mono (and other fonts) are "standard, bold". If other values are written, they will be shown as the current value.
  - PowerPoint: Write the font name "Noto Sans CJK JP Medium" in the Medium font, and do not make it bold. If you do not have it on your PC, follow the rules THM-013 and [Body typefaces](../adr/text-fonts.md).
  - Test: Unit (matching thickness, warning for close faces and check, format selection options for font), e2e (format selection options and drawing, `check --layout`), output (fill in HTML only when using Medium, font name for PPTX).
  - Principle: Follow CSS weight matching and preserve the named weight when a face provides it.

- **THM-017 (agreed)** The line spacing of titles and subtitles depends on the document's language (`lang`, LANG-002).

  **How to write**

  Nothing needs to be written. To change it, write `title { line-height: … }` and the like in the document's or theme's CSS (no `:lang` is needed).

  **Details**

  - In a `lang: ja` document, titles (`title`) are 1.25 and subtitles (`subtitle`) 1.4. In `en`, other languages, and documents without `lang`, titles are 1.15 and subtitles 1.3. A page whose `lang` differs from the document's follows the page's language.
  - Covers, section openers and ordinary pages use the same values; only the text size changes with the layout. The built-in CSS sets `--koma-title-line-height` and `--koma-subtitle-line-height` by the page's language, and titles and subtitles are drawn with them. The three official themes write no line spacing for titles and subtitles.
  - Precedence: `line-height` in an element's `style` > `line-height` written in the document's or theme's CSS > the default by language.
  - Titles that mix Japanese and Latin text are drawn with one line spacing per element too. The gap between title and subtitle, body line spacing and letter spacing do not change.
  - A title that does not fit its frame shrinks as LYT-017 says, keeping its line spacing. The canvas, presenting, HTML, PDF, images and PowerPoint use the same line spacing.

  - Test: Unit (whether the language is written, page marks, default values, official themes do not write the submission), e2e (ja, en, without language, cover, page break, title and subtitle of normal pages, the title of 3 lines is in the cover of the official 3 themes and the subtitle does not move, the long title is reduced in size while maintaining the submission, the element `style` and the document's CSS take precedence, mixed characters, equations with upper and lower cases do not overlap with the next line, the editor, presentation, and PDF are the same).

  Principle: The line spacing of the title and subtitle is determined by the language and CSS (standard first).

- **THM-020 (agreed)** The space of full-width brackets at line ends follows CSS Text 4's `text-spacing-trim`, and the official themes trim it on Japanese pages.

  **How to write**

  Write `text-spacing-trim` with a standard value (`normal`, `space-all`, `space-first`, `trim-start`, `trim-both`, `trim-all`, `auto`) in a theme's CSS, the document's `css:` or an element's `style` (LANG-004).

  **Details**

  - Other values are `bad-value` in an element's `style`. The ordinary CSS cascade and inheritance apply.
  - The three official themes (default, talk, report) use `trim-both` on Japanese pages (`lang: ja`; by LANG-020, a page without a language is read as Japanese too). The theme writes `--koma-ja-text-spacing-trim: trim-both` on `page`, and the built-in CSS puts that value as `text-spacing-trim` on Japanese pages only (a rule without specificity). Japanese pages of themes that do not write the variable, and pages that are not Japanese, are `normal`. A value written in the document's CSS (`page { text-spacing-trim: normal }`) or an element's `style` wins.
  - When the browser knows the value, the browser typesets it. For values it does not know, Koma fills in only part of the standard, where the value applies, and only these two:
    - When a paragraph's first character is an opening bracket `（`, `「`, `『`, `【` or `〔`, the half space before it is trimmed (`trim-start`, `trim-both`, `trim-all`).
    - When a paragraph's last character is a closing bracket `）`, `」`, `』`, `】` or `〕`, the half space after it is trimmed (`trim-both`, `trim-all`).
    - A paragraph is one run of text of a paragraph, heading, table cell, definition-list term or explanation, or a frame such as a title. Footnotes and task items have a number or box in front, so only their ends count. Line ends wrapped inside a paragraph, after a line break (`<br>`), and between brackets side by side are left to the browser. The behaviour of `space-first`, `normal` and `auto` is not filled in.
  - How it is filled in: when drawing, only those two characters are put in marked `span`s, and the trimming CSS (a −0.5 em outer margin on the `span`) is written only inside `@supports not (text-spacing-trim: <value>)` for each value. Where the browser can typeset the value it has no effect, so nothing is trimmed twice. There is no switching per renderer and no measuring on every keystroke. The value is read from a variable holding the same value as `text-spacing-trim` (`--koma-text-spacing-trim`, which Koma adds to each declaration), so even unknown values cascade the same way. The source and tidying are unchanged.
  - When the Chromium Koma draws with knows `trim-both` (`CSS.supports('text-spacing-trim', 'trim-both')` is true), these filling `span`s and their CSS are removed.
  - HTML, PDF, images and the canvas agree.

  - GUI: The editing field in the box shows only the values that the browser can arrange.
  - PowerPoint: Do not change the output (keep the parentheses in full-width).
  - Test: Unit (accepting values and `bad-value`, adding variables, only at the beginning or end of the paragraph, both, not marking brackets in the middle, boldface or the ends of links), e2e (the brackets at the beginning and end of Japanese paragraphs are half filled and do not change in the middle, do not fill them with `normal` in the document's CSS, do not fill them in English pages, both when the browser can and cannot assemble the supplementary CSS, the same in HTML and PDF).

  Principle: The spacing between parentheses at the end of a line is used by CSS's text-spacing-trim (the standard is first).

- **THM-014 (agreed)** The official themes' covers and section openers have no colour bands, no full-width hairlines and no short rule above the subtitle, and use the primary colour only for a section opener's label.

  **How to write**

  Choose the cover or section opener layout (`layout: cover`, `layout: section`); nothing else is needed. Sizes are px of 1920 × 1080, written in the theme's sample frames (THM-011).

  **Details**

  - Section opener frames: a section opener's `label`, `title` and `subtitle` stand in the rows `1fr auto auto fixed` of the theme CSS's grid (THM-023), and do not use the three-line rule below, which is for covers only. The title keeps its bottom edge and grows upward by its lines, and the label stands right above the title's first line (with the sample frames' gap). With a one-line title it is as in the sample; with two or three lines the label stays with the title, and the title does not shrink. The subtitle's frame does not move.
  - Title and subtitle frames (for section openers, as above): a cover's `title` frame is three lines of that layout's title size and line spacing (plus the built-in 0.15em space below the title, rounded up to px). The title sits at the frame's bottom (`align-content: end`, LANG-010). The `subtitle` frame is two lines of that layout's subtitle size and line spacing, aligned to the top. Between the bottom of the title frame and the top of the subtitle frame: 28 px for default, 2.65% of the page height for report (about 28.6 px at 1080 px). So the boundary between title and subtitle stays put whether the title has one line or three. A title of more than three lines shrinks as LYT-017 says.
    - The line spacing used is that of Japanese documents (THM-017: title 1.25, subtitle 1.4; default's cover subtitle is 36 px × 1.4 × 2 = 100.8, so 101). In other languages the line spacing is tighter, leaving space above the title frame and below the subtitle frame.
  - default: the left margin is 96.
    - Cover: the top line has `label` on the left (the same colour and weight 400 as body pages' labels, only the size 26 px). The top right is left free for the document's logo, with no theme element. `title` is 68 px, its frame at y=266 and 266 high (68 × 1.25 × 3 + 10.2, rounded up), its bottom at y=532. `subtitle` is at y=560 and 101 high (36 px, weight 400, the weak text colour ink-2). Below, aligned left: `authors` at y=862 (36 px, 700), `affiliations` at y=922 (28 px, ink-2), `date` at y=966 (28 px, ink-2). The bottom right is left free for the page number.
    - Section opener: `title` is 78 px, its frame at y=416 and 120 high, its bottom at y=536. `label` (30 px, 700, primary colour) is right above the title frame at y=372, 40 high. `subtitle` is at y=560, 140 high.
    - Ordinary pages and the table of contents (outside the cover and section rules; frame values only): an ordinary page (`content`) has `label` at y=4%, 4% high; `title` at y=9%, 9% high; `subtitle` at y=18%, 6% high; `main` at y=30%, 60% high. The table of contents (`outline`) has `label` at y=4%, 4% high; `title` at y=9%, 9% high; `main` at y=26%, 64% high. All are 5% from the left and 90% wide. There are gaps below the label (8%) and above the title (9%), and below the subtitle (24%) and above the body (30%), so nothing overlaps at 16:9 or 4:3.
  - Spacing: the frames of covers, section openers and content pages stand in the rows of the theme CSS's grid (THM-023). The coordinates above are their places when the title is one line and every field is written.
    - On a cover, `authors`, `affiliations` and `date` go from the bottom, and an unwritten one takes no room (the fields above it move down). The gaps between them are written with `margin-block-start`.
    - On a content page, a two-line title moves the subtitle and the start of the body down. The body's bottom edge does not move; only a growing footer band moves it up (THM-024).
    - A one-line title sits right above the subtitle, leaving space above. Second and third lines grow upward.
    - Without a subtitle, its place is simply empty; the title and the lines below do not move.
    - Without `date` or `affiliations`, that line is simply empty; the other lines do not move.
  - Report (the same parts and rules as Default, each in its theme's places): no colour bands, full-width lines or rules. On the cover, `label`, `affiliations` and `date`, and on covers and section openers `subtitle`, are ink-2 at weight 400 (the label at the same weight as body pages' labels, THM-001). `authors` is 700. A section opener's `label` is 700 in the primary colour, standing right above the title's first line (THM-023). Title and subtitle frames follow the rules above.
    - report: aligned left with the same frame roles and order as default. Left and right margins are 4%, and frames widen to the outer margin. Body text is 30 px. The ratios of each element's text, unitless line spacing, and spacing proportional to text size are shared with default.
  - Talk has no default frames for `label` and `subtitle` on the cover, section openers, body pages and table of contents. The cover centres the title, with authors, affiliations and date packed below it. A section opener has only the title; body and table-of-contents pages give the body plenty of room below the title. The source and explicit coordinates are kept, and a tag without a position is treated as having no frame defined.
  - The rule mechanism (the theme's choice): the built-in CSS draws a short rule in the primary colour before the subtitle of covers and section openers only when the theme writes `--koma-heading-rule-width`, `--koma-heading-rule-height` and `--koma-heading-rule-gap` on `page` (and `--koma-heading-rule-margin-inline: auto` to centre it). The three official themes do not. In a theme that does, HTML, PDF and images draw the same picture.

    - PowerPoint: Write it as a rectangle painted in the main color.
  - Test: e2e (the position of the frame of the canvas and PowerPoint, the labels, titles, subtitles, and body text do not overlap).
  - Test: e2e (the position, color, size of each part of the cover, do not use the main color, the title is 1 line or 3 lines, the title below and the subtitle above do not move, the way to fill without a subtitle, the label of the dividing page, only the theme that has set the border is drawn, and the square of the PowerPoint border is drawn only at that time. The frame of the talk and the explicit coordinates, the color, thickness, alignment of the parts of the report and the position of the subtitle), single (the value of the frame of the 3 themes of the formula, frames.golden.json, the formula theme does not draw the border).
  - Principle: 2 (use a general rule). The arrangement of the cover and the separator page is determined by the rows of the grid, not as an exception for stacked frames (THM-023).

## Type hierarchy in default slides (THM-001)

The default theme defaults to rendering the title and the subtitles of regular pages in Bold (700). Do not bold the subtitles on the cover and the separator pages (400, THM-014). Explicitly indicated strong importance within the subtitles (`**…**`) should also be Bold (700). The font is set to Noto Sans CJK JP by default, and font matching for weights other than the included 400 and 700, as well as characters outside the included range, should comply with the constraints of [Body typefaces](../adr/text-fonts.md).

## Number joins and short last lines (THM-001)

These rendering rules leave file contents unchanged. Formatting, copying, and search use the authored characters. No manual no-break spaces or word joiners are required. See `packages/koma/src/render/typeset.ts`, `packages/koma/src/render/text.ts`, and `packages/koma/src/render/fit.ts`.

- **Numbers and units**: Numbers, one regular space, arranged in order of fixed units, and when there are no characters or numbers after the unit, draw that space as a no‑break space (U+00A0) and place the number and unit on the same line (`5 GHz`, `20 mK`, `3.2 %`). The units are located in one table (`KEPT_UNITS`), and include frequency (`GHz`, `MHz`, `kHz`, `Hz`), level (`dBm`, `dB`), temperature (`K`, `mK`, `μK`, `nK`, `°C`), time (`s`, `ms`, `μs`, `us`, `ns`, `ps`), length (`m`, `km`, `cm`, `mm`, `μm`, `um`, `nm`), power, voltage, current (`W`, `kW`, `mW`, `μW`, `V`, `kV`, `mV`, `μV`, `A`, `mA`, `μA`), `T`, `mT`, `Ω`, `kΩ`, `%`. It is read from the longer ones, so `MHz` is not read as `M`. Do not change `5GHz`, which has no spaces, or those with two or more spaces. It works regardless of language.
- **Numbers and Japanese counters**. Keep a recognized counter on the same line as its number when they touch or have one space between them. Draw a single space as U+00A0 or insert U+2060 when there is no space. Match the longest entry from the shared table of Japanese time, page, recurrence, object, person, quantity and section counters. This applies in all languages. Examples include `2 回`, `3本`, and `8 割`.
- **Short last lines**. In a Japanese paragraph or list item that spans more than one line, ignore spaces and word joiners when counting the final line. If only one or two characters remain, try reducing the text width in 1 em increments up to 3 em. Use the first width yielding at least three characters with no additional lines. Keep the original width if none qualifies. Add the reduction on the right, or split it between the sides for centered text. Paragraphs with existing padding on both sides and unmeasurable content keep their original layout. This complements browser `text-wrap: pretty`.
- Body text uses `text-wrap-style: pretty`; titles and subtitles use `balance`. Japanese text breaks at phrase boundaries with `word-break: auto-phrase`, or anywhere when the width is below eight characters. Keep Latin hyphenated words together in text containing kana or kanji. Keep inline math with its opening bracket or preceding phrase and closing bracket or punctuation. Themes and document CSS can override these low-specificity `:where` rules.
- Test: Unit tests cover units and counters, spacing, suffix boundaries, and both Japanese and English. Browser tests cover fitted widths and final line lengths.

## Page and build motion duration

- **THM-031 (agreed)** Two CSS variables set motion duration. The user's reduced-motion preference disables the effects.

  **How to write**

  Set the variables on `page` or its `@layout`. For example, `page { --koma-transition-duration: 400ms; --koma-step-duration: 250ms; }`.

  **Details**

  - `--koma-transition-duration` controls the page transition and defaults to `400ms`. Use the value in effect on the incoming page.
  - `--koma-step-duration` controls an entrance effect and defaults to `250ms`. Use the value on the outermost element entering at that step (LANG-045). Normal CSS inheritance lets the page set the default. Element `style` or document CSS can override an element and its descendants.
  - Use CSS times in `ms` or `s`. `0s` is immediate. Negative or invalid values fall back to the default without a diagnostic.
  - `fade` is linear. `push` and `rise` use `ease-out`. Koma fixes easing.
  - Under `prefers-reduced-motion: reduce`, transitions and steps are immediate. The playback device's preference takes precedence for presentation and HTML. Themes and documents cannot override it.
  - Default, Talk, and Report rely on the defaults.

  - PowerPoint: EXP-009。
  - Test: Unit (reading and default of variables, values that cannot be read, `--koma-step-duration` written in the element becomes the length of the effect of that element), e2e (the length changes when the variable is changed, and the switching and stage with `prefers-reduced-motion: reduce` are changed immediately).
  - Principle: 1 (standard first) / 3 (do not change under invisible conditions). Set the speed as a value in the CSS variable, and keep the settings that reduce movement as the CSS `prefers-reduced-motion`.

## The role of color

- **THM-026 (agreed)** Themes use `--koma-primary` and `--koma-secondary` as colour roles for built-in styles.

  - Primary is the document's principal colour. Default uses `#24557a`, Talk `#0f6b63`, and Report `#3b4754`. It appears in `[text]{.primary}` (THM-029), the ordinary page `subtitle`, section `label`, `fill` boxes, `.chip` backgrounds, the table `accent` class (TBL-009), shapes and lines using `.primary`, and tint (THM-028).
  - Secondary is `#c86d4a` in all three official themes. It colours the left line of `bar` and its 8% background, as well as highlight `==…==` or `.mark`. Highlights mix 50% secondary into the page background using `color-mix(in srgb, var(--koma-secondary, var(--koma-primary)) 50%, var(--koma-background, #fff))`. Secondary also applies to `.secondary` shapes and lines. If secondary is absent, use primary.
  - Chart series do not take the roles. With no explicit `--koma-chart-1` to `--koma-chart-6`, series one to six use the Okabe–Ito colourblind-safe palette in order: `#0072b2` blue, `#d55e00` vermilion, `#009e73` bluish green, `#e69f00` orange, `#cc79a7` reddish purple, `#56b4e9` sky blue. A theme or document `--koma-chart-n` replaces series n alone, and a single series' points take series one's colour like its bars and lines. PowerPoint export uses the same sequence (EXP-008, CHT-004).

  - Test: Unit (the role of reading of the embedded rules, fallback without specifying secondary colors, graph default series, 50% mixture of bands), e2e (drawing with 3 themes and PowerPoint coloring).
  - Principle: 1 (standard comes first) / 6 (the name describes the value). Align it with the role name (primary/secondary) and avoid confusion with the character emphasis (`em`) or HTML's `mark`.
- **THM-027 (agreed)** Text placed on a role colour uses `--koma-on-primary` or `--koma-on-secondary`. When omitted at the rule or element that sets the role colour, Koma chooses whichever of white (`#ffffff`) or the page text colour gives the higher WCAG contrast ratio. If the chosen colour still falls below 4.5:1, `role-contrast` reports a note without altering rendering.

  - Test: Unit (with a bright role color as the text color, white with a dark role color, explicit specification priority, `role-contrast`).
  - Principle: 1 (standard first) and 4 (one method for one thing). Follow CSS `contrast-color()` for the automatic choice and respect an explicit on-color.
- **THM-028 (agreed)** Soft tints (`.tint` and plain callouts) mix `--koma-primary` at 6% into the page background (`color-mix(in srgb, var(--koma-primary) 6%, var(--koma-background, #fff))`) as an opaque fill.

  - Test: Unit (rules for 6% mixing, light and dark ratio of 3 themes), e2e (following and PowerPoint coloring when changing the main color).
  - Principle: 1 (standard first) / 4 (do not overlap the determination method). Do not have a light background with a different variable, and create the main color from `color-mix` in CSS.
- **THM-029 (agreed)** Official themes provide `.primary` for primary-coloured inline text (`[word]{.primary}`) and `.primary` / `.secondary` for shapes and lines. Inline text has no `.secondary`, and boxes/callouts attach no built-in look to `.primary` or `.secondary`.

  - Test: Unit (`span.primary` • 2 classes of shapes and lines).
  - Principle: 4 (do not combine determination methods) / 6 (names represent the body). Use the role name as the class name directly, and eliminate the double specification of `accent` and `primary`.

## Text classes


- **THM-018 (agreed)** The official themes have the text classes `.sup`, `.sub` and `.mark`.

  **How to write**

  In text, write `[1]{.sup}` and the like; superscript is usually `^{…}`, subscript `_{…}` and highlight `==…==` (LANG-011). The names follow HTML's element names; they are written alongside `.chip` (LANG-011) and can be redrawn with the document's CSS. The official themes (default, talk, report) have them, so `unknown-class` is not reported.

  **Details**

  - `.sup`: `vertical-align: super`, text at 0.75em, `line-height: 0` (the line does not get taller).
  - `.sub`: `vertical-align: sub`, text at 0.75em, `line-height: 0`.
  - A highlight is drawn as a band of the `--koma-mark` colour over the lower 40% of each line. Its colour and height ratio (`--koma-mark-height`, `40%` by default) can be changed with the document's CSS. Text colour, weight and line spacing are inherited, and no space is added. Each wrapped line is drawn the same way. Body text and the default band have a contrast of 4.5:1 or more. The compatibility class `.mark` can be set independently of the document's CSS.
  - Text with both `.sup` and `.sub` gets `.sub`, written later in the theme's CSS.
  - Superscripts and subscripts in math are written `$x^2$`. `.sup` and `.sub` are for characters in text (`1^{st}`, `H_{2}O`, note marks).

  - GUI: Avoid writing both `.sup` and `.sub` on the same text. Complete `.sup`, `.sub` and `.mark` after `[text]{.` in Source.
  - GUI: Hide markers and render the style in the in-place editor (BOX-011).
  - Test: Verify all three themes include the three classes without unknown-class diagnostics, normal text over `--koma-mark` meets 4.5:1 and superscript preserves line height. Verify raised, smaller text on canvas and in HTML export.

  Principle: Style highlight through CSS independently of text content.
