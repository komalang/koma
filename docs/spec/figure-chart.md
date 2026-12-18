# Figures and charts

`[figure:]` pairs an image or chart with a caption. Use `[image:]` for an image and `[chart:]` for a chart with axes. Each element name defines how its body is parsed. Attribute tuples and quoting follow [Attribute value types and order](attribute-values.md) (LANG-036, LANG-037).

## Element bodies

- **LANG-035 (agreed)** An element's body is read in the one way set for the element's name. For each element, one rule says where child elements may stand, what is read as Markdown and what goes to another grammar.

  **How to write it**

  | Element | Child elements | Markdown | Body in another grammar |
  | --- | --- | --- | --- |
  | Directly on a page | Allowed | Text between elements (a bare text box, LANG-008) | None |
  | Frames (`title`, `main` and so on), `box`, `callout`, `shape`, `col`, `row` | Allowed | Text between the children | None |
  | `group` | Allowed | As if written in the parent (LANG-027) | None |
  | `figure` | What it shows (LANG-034) | Text outside what it shows is the caption | None |
  | `table` | Not allowed | The caption and notes; without `src`, one table (TBL-007) | The CSV or TSV of `src` (a file) |
  | `math` | Not allowed | Not read | TeX |
  | `code` | Not allowed | Not read | The language of `language` |
  | `diagram` | Not allowed | Not read | Mermaid |
  | `chart` | Not allowed | Not read | CSV (CHT-002) |
  | `image`, `curve` | Not allowed | No body (`:]`) | None |
  | `line` | Not allowed | The body is kept and not drawn (INS-013) | None |

  **Details**

  - In a body in another grammar (`math`, `code`, `diagram`, `chart`), neither elements, Markdown nor comments (a `;` at the start of a line) begin. What remains of each line after its structural indentation (depth × 2 spaces, and 2 more) is the body: further indentation, symbols, `[`, `]`, `$` and `;` are kept as body text. The closing `]` stands on its own line at the opening's depth (LANG-004).
  - A `+++` at column 0 is a page break in any body, and a recovery point that does not carry an unclosed element over to the next page (LANG-003). The same holds inside a `chart`'s CSV.
  - Text written in an element without a body (`image`) keeps its source, is not drawn and is reported (`image-body`, LANG-034).
  - A theme's custom tag reads its body as the element it `extends`. An element whose body is in another grammar cannot be extended.

  - Test: Unit coverage checks child, Markdown and raw bodies by element, recovery at column-zero `+++`, and LF, CRLF and CR.
  - Principle: 4 (one rule per case). Choose the body grammar by element name. `[shape:]` and the transitional `[circle:]` follow `[box:]`.

## Figures and images

- **LANG-034 (agreed)** A figure (`[figure:]`) is a container holding what it shows and the text of its caption; the picture itself is written as an image (`[image:]`). A figure is written one way: what it shows as a child, and the rest of its text as the caption.

  **How to write it**

  ```koma
  [figure:
    [image src="assets/decay.svg" alt="Sound level falling over time in three rooms":]
    How the echo fades in each room
  ]

  [image x=70% y=10% w=20% src="assets/logo.svg" alt="":]
  ```

  A picture without a caption is written as `[image:]` alone. A chart with a caption is wrapped in `[figure:]` the same way.

  **Details**

  - The attributes of `[image:]`: `src` (the same path and safety rules as other image references), `alt` (alternative text; nothing is reported when it is left out; a decorative image has `alt=""`), `crop` (cropping, as a list `crop=(0, 0, 10%, 0)`, with the order and meaning of the cropping in LANG-004), and the common `x`, `y`, `w`, `h`, `#id`, classes, `style`, `step` and `rotate`. It has no body. Text in its body keeps its source, is not drawn and is reported as `image-body` (error), with one fix that wraps it in a figure as its caption (it may change the meaning). An empty `src` is reported as a missing reference, `bad-value` (`image src`).
  - The attributes of `[figure:]` are only the common `x`, `y`, `w`, `h`, `#id`, classes, `style` and `step`. An `[image:]` inside a figure gives the figure's picture only its `src`, `alt` and `crop`; the figure decides place, size, `#id`, classes, look and `step`. `src`, `alt` and `crop` on the tag of a figure that holds an `[image:]`, and the other attributes of the inner `[image:]`, have no effect: their source is kept and they are reported as `figure-attribute-ignored` (warning); the picture is the `[image:]`'s.
  - What a figure shows: `[image:]`, `[chart:]`, `[diagram:]`, `[math:]` and `[code:]`. A line at the structural position of the figure's body (after depth × 2 spaces) that starts an element with one of these names (the element form of LANG-006) is shown; every other line is the caption's Markdown. The caption is one run of lines, before or after what is shown (or between two shown elements); it holds any Markdown a `<figcaption>` holds: paragraphs, lists, math, links and emphasis. Caption lines on both sides of a shown element split the caption: the figure keeps its source, is held with its content and not drawn, and is reported as `figure-caption-split` (error), with one fix that writes the caption after what is shown, a blank line between its parts. A caption that starts on the opening line (`[figure: Before`) has no fix; it is reported with the detail `opening-line`, and the words say to move it onto its own line after what is shown. The formatter does not reorder lines.
  - Two or more shown elements stand side by side at equal widths in the figure's area, with one caption under them all (no caption for each). Any other element (`[box:]`, `[table:]`, `[col:]`, a nested `[figure:]` and so on) as a child keeps its source, is not drawn, and is reported as `figure-child-unsupported` (error). A table has its own caption and notes (TBL-007), so it is not wrapped in a figure.
  - Size, the caption's place, `align-content`, lines (`border-*`) and rounded corners follow the figure rules of LANG-004, reading "the picture" as "the area of what is shown". An `[image:]` placed on its own is drawn by the size rules of a figure without a caption.
  - An empty `[figure:]` is kept as an unfilled field of a new page. A figure with a caption and nothing shown is reported as a missing reference.

  - App: Dragging, pasting, or choosing Image… (AST-001, INS-002) writes `[image:]`. With an image selected, Caption (`format-figure-caption-shown`) wraps it in `[figure:]` and starts editing the caption. Turning Caption off removes the caption and wrapper, combining the figure's ID, classes, placement and appearance with the image's `src`, `alt` and `crop`. Preserve the wrapper and source if the figure contains comments or other elements or if its attributes cannot apply to the inner image. Each direction takes one Undo step. A bodyless image can be wrapped whether its source spans one line or more. Source, alternative text, file selection, crop and replacement edit the inner image attributes.
  - App: Select a chart, diagram, display formula, or code block and use the same Caption control to wrap it and move its placement to the figure. Clearing Caption restores the child with that placement when the figure contains only that child and its caption. Keep wrappers that carry comments, other elements, or attributes that cannot be transferred. Keep the child's exact content and use one Undo step for each action.
  - PowerPoint: Export an image and caption text box, and follow CHT-004 for charts. HTML uses `figure` for the depicted content and `figcaption` for the caption. Embed animated GIFs as-is for PowerPoint playback. Embed the first frame of animated PNG and WebP as PNG.
  - App: A caption of more than one paragraph, a list or math is edited on the canvas as the Markdown it is; a one-paragraph caption is edited on one line. A held figure (`figure-caption-split`) offers no place to edit until its caption is one run.
  - Test: Unit coverage distinguishes depicted content from caption, handles line-initial `\[`, and checks `image-body`, `figure-caption-split` and `figure-child-unsupported`. Rendering and E2E check image insertion, one-step Undo in both caption directions, retained figure geometry and caption placement, canvas animation, first frames in thumbnails, reduced-motion mode and PDF, and original GIF in PowerPoint.
  - Principle: 1 (standards first), 3 (use visible conditions) and 5 (one sentence). The caption is the flow content of HTML's `<figcaption>`, written in one place, so the canvas, the Properties panel and every export edit and draw one source range. Playback uses HTML `<img>` and CSS `prefers-reduced-motion` without a Koma attribute. The output medium and the viewer's settings determine playback.

## Charts

- **CHT-001 (agreed)** A chart (`[chart:]`) draws axes, ticks and a legend from its type, data and axis settings, as in PowerPoint or Keynote.

  **How to write**

  ```koma
  [chart type=bar y-title="残響時間（秒）":
    部屋,500 Hz,2 kHz
    講義室,1.2,0.9
    音楽室,1.8,1.4
    会議室,0.6,0.5
  ]

  [chart f="sin(x); cos(x)" labels=("sin", "cos") domain=(-pi, pi) range=(-1.2, 1.2):]

  [figure:
    [chart type=line src="assets/rooms.csv" x-title="時間（秒）" y-title="音の大きさ（dB）":]
    部屋ごとの音の減り方
  ]
  ```

  **Details**

  - `type` accepts `bar` (vertical bars), `line`, `scatter` and `pie`. The default is `line`. Other values produce `bad-value` for `type`. Extend existing types with attributes for error bars, log scales, horizontal bars and stacking.
  - Use exactly one data source: body CSV (the GUI default, CHT-002), `src="data.csv"` for CSV or TSV inside the document folder, or a function `f`. External files follow the table's `src` rules and are reread before presentation and export.
  - The first row contains headers. Headers from the second column name the series in the legend. Bar and line charts use the first column for category labels. Line charts with a wholly numeric first column use a numeric x-axis. Scatter charts use the first column for x-values. Pie charts use the first column for labels and the second for values. Extra pie columns are ignored with `bad-value`.
  - `f` uses curve expressions (LANG-031) and the same `functions:` definitions. Separate series with a semicolon, as in `f="sin(x); cos(x)"`. `labels=("…", …)` sets legend names, which otherwise use the expression. `domain` defaults to 0–1. `f` requires `type=line` or an omitted type. Other types produce `bad-value` for `type`. `labels` applies to functions only. CSV uses headers and reports `bad-value` for `labels`.
  - `domain=(left, right)` sets the horizontal axis range and `range=(bottom, top)` sets the vertical range, matching curve names and order. Omitted bounds round outward to steps from the 1–2–5 series. Bars include zero. Axis titles `x-title` and `y-title` may use inline `$…$` math. Draw about five ticks with precision derived from the step.
  - `legend` accepts `auto` (default), `none`, `top`, `right` and `bottom`. Auto places legends below charts with at least two series and always shows a pie legend.
  - Size and place a chart with the shared `x`, `y`, `w`, `h`, `#id`, class, `style` and `step` rules. Follow image sizing for remaining parent space, equal division and explicit `h`. With no intrinsic size, a chart in a content-sized parent or with only explicit position has height three fifths of its width.
  - The first release has no per-series child elements such as `[series:]`. Theme series colors and classes determine per-series color and line appearance (CHT-003).
  - Use `[curve:]` (LANG-031) for decorative curves without axes and `[chart:]` for charts. Documentation and examples use the chart element for axes.
  - Test: Unit coverage checks attributes, matching types and data, functions and labels, and rounded ranges. E2E renders all four types and a function chart and reopens them.
  - Principle: Standards first. One chart element draws axes, ticks and legends consistently from tabular or function data.

- **CHT-002 (agreed)** Body CSV is raw text, like math and code bodies. Remove structural indentation and parse it with the shared table CSV reader.

  **How to write**

  Starting after the `[chart …:` line, indent CSV one level inside the element. Close with `]` at the opening indentation.

  **Details**

  - Acceptance: After removing structural indentation, read with the `[table src]` rules for UTF-8, commas, double quotes, escaped double quotes, and limits. Quoted newlines and commas such as `"Tokyo, JP"`, a leading semicolon, `$5` and `[速報]` stay data under LANG-035. Only column-zero `+++` starts a new page (LANG-003).
  - Trim and parse numeric value cells, such as `12`, `-0.5` and `1e3`. Empty cells produce a gap in a line or an omitted bar. Invalid cells such as `1,234`, `12%` and `3 s` also produce missing points and a `chart-not-number` warning at the first affected cell's row and column. Ragged rows produce `csv-uneven`.
  - With two or more of body CSV, `src` and `f`, preserve all source, draw only the frame, and report the supplied sources with `chart-data-conflict`. No data source or a header-only source produces `chart-no-data`.
  - Formatting (LANG-019) aligns structural indentation and leaves CSV content unchanged.
  - Test: Unit coverage checks the acceptance examples, indentation, recovery at column-zero `+++`, `chart-not-number`, `chart-data-conflict` and `chart-no-data`.
  - Principle: Use the same CSV semantics for tables and charts and preserve the contents of raw blocks.

- **CHT-003 (agreed)** Render charts as SVG in HTML, PDF and images. The theme styles axes, ticks and legends.

  **Details**

  - Use the in-house curve renderer in `packages/koma/src/render/` and the formula parser in `packages/koma/src/core/lang/semantics/charts/formula.ts`. Keep data parsing and axis calculation in DOM-free `core/`. The renderer uses no external chart library. Measure before adding lazy loading. See [language revisions](../adr/koma-language-revisions.md).
  - Sample function series at about one point per pixel of width, from 2 to 2,000 points, and break the line at missing values.
  - Use theme series colors `--koma-chart-1` through `--koma-chart-6` in order. If omitted, use the Okabe–Ito colourblind-safe palette (THM-026). Axes and ticks use crisp text-colored lines in a publication style: numeric x–y charts (functions, scatter and numeric lines) are boxed by four spines with inward ticks on every side, and categorical charts (bars and categorical lines) keep a left and bottom spine with inward ticks on the value axis only. Series are drawn under the axes; bars are cut at the plot area, while lines and points may bleed about a point's width past it so a curve along an end is not cut in half. Tick labels use tabular figures and a true minus sign (U+2212). Labels use the theme's body face at a smaller size. These are theme variables under UI-004.
  - Test: Rendering checks axis, tick and legend placement, the boxed and L-shaped frames, inward ticks, the minus sign and color variables. E2E checks parity across canvas, presentation, HTML and PDF and retains slide colors in dark app appearance.

  Principle: Style all series through shared color variables and rendering rules.

- **CHT-004 (agreed)** Export native PowerPoint charts whose data can be changed with Edit Data.

  **Details**

  - Place each chart part (`ppt/charts/chartN.xml`) at the same coordinates and dimensions. Use vertical `c:barChart` for bars, `c:lineChart` for categorical lines, `c:scatterChart` for numeric lines or scatter, and `c:pieChart` for pies. Copy explicit axis bounds, titles, legend position, and series names and colors. Major tick marks point inward (`c:majorTickMark val="in"`) on value axes, and a category axis has none, as on the page (CHT-003).
  - Use 201 samples per function for a smooth scatter series (`c:scatterStyle val="smoothMarker"`) with no visible markers. Leave missing values blank.
  - Embed a small `.xlsx` workbook with the same data under `ppt/embeddings/` so Edit Data can modify it.
  - PowerPoint opens the export without requesting repair (EXP-002).
  - Test: Check XML chart parts, bounds, inward tick marks, smooth scatter and workbook references. E2E checks the exported file can be read again.
  - Principle: Map a chart to the native chart format when the target supports editable chart data.

- **CHT-005 (agreed)** Insert a chart type with sample data from the toolbar's Chart action.

  **Details**

  - Place Chart beside Table in the Insert group (INS-001), as in Keynote. The menu shows current-theme previews and names for Bar, Line, Pie, Scatter, and Function, three to a row like the Shape and Table galleries.

    ```text
    ┌ Chart ─────────────────────┐
    │ ┌──────┐ ┌──────┐ ┌──────┐ │
    │ │ ▇ ▅  │ │  ╱╲_ │ │ ◔    │ │
    │ │▇▇▅▃  │ │ ╱    │ │      │ │
    │ └──────┘ └──────┘ └──────┘ │
    │   Bar      Line      Pie   │
    │ ┌──────┐ ┌──────┐          │
    │ │ · :· │ │ ∿∿   │          │
    │ │ :·   │ │      │          │
    │ └──────┘ └──────┘          │
    │ Scatter  Function          │
    └────────────────────────────┘
    ```

  - Selecting one writes and selects a centered `[chart:]` with explicit position and size and fictional sample data with three categories and two series. A function uses `f="sin(x)" domain=(0, 2 * pi)`. One Undo restores the prior state. Follow INS-002 during text input and localize sample labels like other insertion defaults.
  - Offer the same five choices in the command palette and phone Insert bar.
  - KomaDocs' control register lists `insert-chart`, `insert-chart-bar`, `-line`, `-pie`, `-scatter`, `-function` and `phone-insert-chart` under UX-001.
  - Test: E2E checks five choices, inserted source, one Undo, the command palette and a 390 px wide phone Insert bar.
  - Principle: Use one insertion path and one Undo step for the five chart choices.

- **CHT-006 (agreed)** With a chart selected, put the Chart section first in the Properties panel. It edits type, axes, legend and data.
  - Principle: Expose chart data and axis controls together and use one undoable source edit per action.

  **Details**

  - In order, show the type, x and y axis titles, horizontal and vertical bounds (blank uses Auto), legend and data. Follow with the figure's Caption, placement and style.

    ```text
    Chart
    Type              [ Bar         ▾]
    X-Axis Title      [ Room          ]
    Y-Axis Title      [ Reverb (s)    ]
    Horizontal Range  [ Auto ] – [ Auto ]
    Vertical Range    [ 0    ] – [ 2    ]
    Legend            [ Auto        ▾]
    Data              [ Edit Data ]  [ Read from File… ]
    ┌────────┬────────┬────────┐
    │ Room    │ 500 Hz │ 2 kHz │  ← Table opened by Edit Data
    │ Lecture │ 1.2    │ 0.9   │    + Row   + Column   −
    └────────┴────────┴────────┘
    □ Caption
    ```

  - Edit Data opens a small table in the pane. Each committed cell writes body CSV in one Undo step. Add or remove rows and columns using plus and minus. Keep canvas interactions for selection and movement, with data editing in the separate table as in PowerPoint and Keynote.
  - With `src`, show a read-only table plus the source field and refresh action, as with table `src`. Read from File… chooses CSV or TSV and writes `src` while removing body CSV in the same edit.
  - For functions, replace the data grid with the formula field, legend names and horizontal range as in the curve formula section. Separate series with semicolons and show each on its own line.
  - Each write takes one Undo step. Preserve and report unreadable values.
  - The control register records `format-chart-type`, `format-chart-x-title`, `format-chart-y-title`, `format-chart-domain-min`, `-max`, `format-chart-range-min`, `-max`, `format-chart-legend`, `format-chart-data-edit`, `format-chart-data-grid` including row and column add/remove, `format-chart-src`, `format-chart-src-choose`, `format-chart-f` and `format-chart-labels`. Caption uses `format-figure-caption-shown`.
  - The English labels are Chart, Bar, Line, Pie, Scatter, Function, Edit Data, Read from File… and Legend. Japanese labels come from the Japanese message catalog. Verify light and dark screenshots.
  - Test: E2E checks writing and undoing each field, CSV from grid editing, read-only mode with `src`, and the fields for functions.

## Chart examples and editing details

The pie sample uses three categories and one series. The scatter sample uses a numeric first column and four data rows (CHT-005). In the compact editor, the Chart entry is first in More and opens the same five chart choices.

An explicit axis range or domain has two endpoints. If a user enters one endpoint, keep the currently displayed value for the other. Clearing both endpoints restores automatic scaling. The chart data controls also provide a file picker and a refresh action (CHT-006).

A chart placed inside a figure keeps the Chart section and the figure caption controls. Adding a caption to a bare chart wraps it in a figure and transfers its placement and step attributes. Clearing a caption unwraps the chart when the figure has no other elements or comments. Rendering a wrapped chart inside a figure is supported. Other renderable elements follow the scope stated in LANG-034.
