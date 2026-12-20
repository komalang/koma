# LANG: Koma language grammar

This document is the canonical grammar of `.koma` (ADR-0014). It records the current rules. The [language revision history](../adr/koma-language-revisions.md) records prior changes. Give the reason for any agreed item without a test in `scripts/check-spec.mjs`.

The language specification is organised across four areas.

| Document | Scope |
| --- | --- |
| This document | Grammar and normative notation, including document CSS |
| [Semantics and diagnostics](language-semantics.md) | Placement, dimensions, subdivision, footnotes, the core tree, and diagnostic codes |
| [Layouts](layouts.md#koma-document-layouts) | Page layouts and numeric defaults, including footnotes, footers, and cover placement |
| [Koma source](language-source.md) and [rendering](render.md#html-elements-and-reading-order) | GUI writeback, round trips, source colouring, formatting, and HTML structure |

<!-- spec:reserved-version -->
A document declares no language version. The document setting key `koma` is reserved: written in document or page settings, it is reported as `reserved-setting` and sets nothing.
<!-- /spec:reserved-version -->

<!-- spec:versions -->
Compatibility policy: during 0.x, a minor version (0.1 to 0.2) may change what notation means, and a patch version (0.1.0 to 0.1.1) never does. Each change comes with a one-off migration script and release notes, and older notation is not read for compatibility. When the notation is settled the version becomes 1.0.0, and meanings no longer change. The first release is 0.1.0; until then the development version number stays.
<!-- /spec:versions -->

The goal is predictable editing. Writing by hand, editing through the GUI, or asking an agent to change part of the text leaves unrelated source intact.

## Grammar

<!-- spec:grammar -->
The individual rules are normative. The grammar outlines the structure. Indentation depth starts at zero, with two spaces per level. Root delimiter lines (`===`, `---`, `+++`, `:::`, `"""`) start in column 0.
<!-- /spec:grammar -->

<!-- spec:grammar-peg -->
```peg
# Document and pages
Document                <- BOM? Preamble Page (PageBreak Page)*
Preamble                <- BlankLine* (DocumentSettings BlankLine*)?
DocumentSettings        <- DelimiterLine('=') YamlLine* DelimiterLine('=')
Page                    <- (BlankLine / CommentLine(0))* PageSettings? PageItem*
PageSettings            <- DelimiterLine('-') YamlLine* DelimiterLine('-')
PageBreak               <- DelimiterLine('+')
PageItem                <- Element(0) / Notes / Memo / CommentLine(0) / BlankLine / Recovery / PageText
Notes                   <- '"""' (HorizontalSpace+ AttributeAssignment)* HorizontalSpace* LineEnd NoteLine* '"""' HorizontalSpace* LineEnd
Memo                    <- ':::' ':'* (HorizontalSpace+ AttributeAssignment)+ HorizontalSpace* LineEnd MemoLine* ':::' ':'* HorizontalSpace* LineEnd

# Elements and tags
Element(depth)          <- Indent(depth) (SingleLineElement / MultiLineElement(depth))
SingleLineElement       <- '[' Tag HorizontalSpace* ':' ' '? Content? ']' HorizontalSpace* LineEnd
MultiLineElement(depth) <- '[' Tag AttributeLine(depth)* TagEnd(depth) ' '? Content? LineEnd ContentLine* ElementEnd(depth)
Tag                     <- (TagName / IdShorthand / ClassShorthand) (HorizontalSpace+ Attribute)*
AttributeLine(depth)    <- HorizontalSpace* LineEnd Indent(depth + 1) Attribute (HorizontalSpace+ Attribute)*
TagEnd(depth)           <- (HorizontalSpace* LineEnd Indent(depth + 1))? HorizontalSpace* ':'

# Attributes and values
Attribute               <- IdShorthand / ClassShorthand / AttributeAssignment
IdShorthand             <- '#' Id
ClassShorthand          <- '.' ClassName
AttributeAssignment     <- AttributeName '=' AttributeValue
AttributeName           <- Word
AttributeValue          <- QuotedString / ValueList / UnquotedScalar
QuotedString            <- '"' (Escape / !('"' / '\\' / LineEnd) .)* '"'
UnquotedScalar          <- (Dimension / Percentage / Number / HashValue / Word) &(HorizontalSpace / ':' / ']' / LineEnd)
Word                    <- [A-Za-z] [A-Za-z0-9_-]*
Number                  <- [+-]? (Digit+ ('.' Digit+)? / '.' Digit+) ([eE] [+-]? Digit+)?
Percentage              <- Number '%'
Dimension               <- Number Unit
HashValue               <- '#' Id
ValueList               <- '(' HorizontalSpace* (ValueListItem (HorizontalSpace* ',' HorizontalSpace* ValueListItem)*)? HorizontalSpace* ')'
ValueListItem           <- QuotedString / ValueList &(HorizontalSpace* (',' / ')')) / Expression
Expression              <- (Parenthesized / !(',' / ')' / '(' / '"' / LineEnd) .)+
Parenthesized           <- '(' (Parenthesized / !(')' / LineEnd) .)* ')'

# Common lexical rules
DelimiterLine(c)        <- c c c c* ReservedDelimiterSuffix? HorizontalSpace* LineEnd
ReservedDelimiterSuffix <- HorizontalSpace+ (!LineEnd .)+
BlankLine               <- HorizontalSpace* LineEnd
CommentLine(depth)      <- Indent(depth) ';' (!LineEnd .)* LineEnd
Indent(0)               <- ''
Indent(depth + 1)       <- '  ' Indent(depth)
HorizontalSpace         <- ' ' / '\t'
LineEnd                 <- '\r\n' / '\n' / '\r'

# Recovery and diagnostics
Recovery                <- MisplacedPageSettings / ReservedBlock
MisplacedPageSettings   <- DelimiterLine('-')
# Marks a reserved block. Its full extent is described below.
ReservedBlockStart      <- ':::' ':'*
```
<!-- /spec:grammar-peg -->

<!-- spec:grammar-notes -->
- A `+++` in column 0 breaks the page even inside an element, code, math, CSS, YAML or notes. Recognize page breaks first and confine other structures to a page (LANG-003).
- `PageText` is prose written directly on a page. Each consecutive run enters the page's flow as one `[box:]` with no explicit position. A line beginning with `[` in column 0 that produces `missing-colon` or `unclosed-element` falls outside that prose (LANG-008).
- The name, each ID shorthand and each class shorthand are separate words; the joined form of 0.1 (`box#id.card`) is not read (LANG-004). Attribute lines are two spaces deeper than the opening line. The tag-ending `:` can follow the last token or stand alone at the same depth as an attribute line (LANG-004 and LANG-005).
- `ContentLine` and `ElementEnd` follow the rules for the kind of content. An ordinary multiline element closes with a `]` on its own line at the opening depth or at the end of the last content line. Comments are recognized at the start of a page or notes line or after structural indentation in an element. Code and math fences and raw element content keep them as text (LANG-003, LANG-004, LANG-011 and LANG-012).
- `Recovery` shows the main line-based recovery cases. A `---` after content is preserved as a line. A `ReservedBlock` is isolated starting at a `:::` in column 0 that does not open a `Memo` and ending at its matching closing line or the end of the page. An unquoted attribute value with no lexical kind is preserved, and the attribute's rules determine its interpretation and diagnostic (LANG-002, LANG-020 and LANG-036).
<!-- /spec:grammar-notes -->

## Document rules

- **LANG-001 (agreed)** A document is made of elements placed on its pages and the text inside them. The specification keeps the names for what is written (the source) apart from the names for what is read (the core).

  **How to write**

  An element is written in square brackets, `[tag attr: content]`, with text in Markdown and LaTeX inside.

  **Details**

  - Source: the whole bracketed block `[tag attr: content]` is a Koma element, or simply an element. The leading name (such as `title` or `col`) is the tag name. Markdown and LaTeX may be written inside an element. This is not HTML's tag syntax.
  - Core: the tree that reading produces. Its `Node` is a general node that also stands for pages, notes and the like; it is not the same idea as an element in the source. The core's code uses names that fit each responsibility and does not call every general node an element. A generated area or a drawn rectangle is not, by itself, an element written in the source. Drawing, export and the GUI use the core.
  - The theme decides the look and the default positions and sizes of the layouts. Positions and sizes written in the document take precedence over those defaults (LANG-009).

  - Test: Unit tests check that the source produces the core tree.

  Principle: Name source elements and parsed structures according to their distinct responsibilities.

- **LANG-002 (agreed)** Document settings apply to the whole document and are written as YAML between `===` lines at the top of the file.

  **How to write**

  Put a `===` line at the top of the file, write `title`, `type`, `size`, `theme` and the like in YAML, and close with another `===` line. Page settings are written separately, in each page's `---` block (LANG-020).

  ```koma
  ===
  title: Talk
  size: 16:9
  ===

  ---
  layout: cover
  ---

  [title: Why echoes]

  +++

  [title: Next]
  ```

  **Details**

  - Document settings belong to no page. Reordering, duplicating or deleting pages leaves them at the top, comments and unknown keys included.
  - `title`, `type`, `size`, `theme` and the like apply to the whole document. `type` is the document kind (`slide`, `article`, `poster`, PAGE-003) and `size` the page size (PAGE-001); the two are independent. The rules for each value follow LANG-020 and LANG-021.
  - Editing settings keeps unknown information, quoting, comments and line breaks. Unclosed YAML keeps its source and is reported as `unclosed-settings`; its content is never read as elements instead.
  - No `#lang` declaration is needed. Document settings and page settings may each be left out; content without an opening marker is the first page.

  Principle: Use `title` for the title and keep the value aligned with that meaning.

## Pages and elements

- **LANG-003 (agreed)** A page break is a line of three or more `+` in column 0, separating one page from the next.

  **How to write**

  After a page, write a line of `+++` alone, starting at the beginning of the line. None is needed before the first page.

  **Details**

  - A line of three or more `+` in column 0, followed by the end of the line or a space, is a page break. It opens nothing, and the next page starts with a fresh reading state. Even inside an element, code, math, CSS, YAML or notes, it is a boundary in column 0, and a structure left unclosed is not carried to the next page. An indented mark stays in the body.
  - Each delimiter has one role: `===` document settings (LANG-002), `---` page settings (LANG-020), `+++` a page break. `---` is never a horizontal rule; a horizontal rule is `***` (`___` is read too, LANG-011).
  - `===`, `---` and `+++` are delimiters with three or more characters in column 0. The count has no meaning and is kept as written when editing. Nothing is reported for the count; only explicit tidying makes it three (LANG-019).
  - What follows a delimiter is reserved for attributes added later. Any character other than trailing spaces keeps its source, is reported as `delimiter-text-reserved`, and means nothing. A `+++` with text still works as a recovery point.
  - The first page needs no leading `+++`. Consecutive boundaries make empty pages. Trailing spaces, a byte order mark, line ends and source outside the language are kept.
  - **Comments**: from a `;` at the start of a line to the line's end is a comment for yourself, neither shown nor exported, and kept in the source. It is a comment directly on a page, inside an element, in bare text and in notes. Inside an element, a `;` after the structural indentation (up to depth × two spaces) starts a comment. Inside code and math fences, the bodies of `[code:]`, `[math:]` and `[diagram:]`, settings YAML (whose comments are `#`) and CSS, it does not. A `;` in the middle of a line and a full-width `；` are text. To start a line with a literal `;`, write `\;` (`\;` draws `;` in the middle of a line too). A comment at the root is not guessed to belong to a page, and a move, deletion or duplication whose owner is unclear is not applied.
    - The standard form is `; comment` (one space after the `;`). `;comment` without the space is read as a comment too. The app and the examples write the standard form. Ordinary saving keeps what was written; only explicit tidying (LANG-019) adds the space. A `;` line with nothing after it, and a line of several `;` such as `;;`, get no space. `//` is ordinary text, not a comment.

  - App: In the source pane, Cmd+/ on macOS or Ctrl+/ elsewhere adds canonical `; ` to the selected lines or removes it if every selected line is a comment (CMD-006). Insert it after common structural indentation, or at the start of a notes line. Skip settings YAML, its `===` and `---` delimiters, the notes delimiter `"""`, and blank lines. Include fenced code or math and raw code, math, or diagram bodies only when the selection includes their opening line. Removal strips only the semicolon and one following ASCII space. Toggling twice restores the original lines, and each toggle is one undoable edit.
  - GUI: Preserve comments during text edits.
  - Principle: Use one role per delimiter and one comment marker, `;`.
- **LANG-004 (agreed)** A Koma element (below, simply an element) is something placed on a page, written in square brackets.

  **How to write**

  Write `[tag: content]`. Separate the tag name and attributes with spaces and follow the tag with `:`. Write attributes as `key=value` or with the shorthands `#id` and `.class`. When the content runs over several lines, open with a `[tag:` line and usually close with a line of `]` alone at the opening's depth. Elements written inside are indented two spaces deeper per level.

  ```koma
  [title: a one-line element]

  [box #memo .card x=10% y=50% w=40%:
    a multi-line element
    [box .tint: a nested element]
  ]
  ```

  **Details**

  - **One-line form**: `[tag: content]`. The whole line is in brackets, and the brackets match.
  - **Multi-line form**: it starts with `[tag:` and runs to its closing `]`. The tag ends with `:`, and may be split over several lines (LANG-005). The body may start right after the colon or on the next line. At most one space right after the colon on the opening line is a separator; anything after it is body. On later lines, up to depth × two spaces are structural; tidying adds what is missing, and more is kept as body. The closing `]` may stand on its own line or end the body's last line. Matching brackets in the body, Markdown links, images and footnotes, an escaped `\]`, and brackets in inline code, math or fences do not close. To write an unmatched `]` at a line end as text, write `\]`. An opening line without `:` is not an element (LANG-006). A `:` inside quotes is part of the value. An unclosed element keeps its source and a diagnostic.
  - **Tag**: the standard form is `name #id .class .class key=value…`, ending with `:`. A tag holds a name and attributes, written as `#id`, `.class` or `key=value`. The name, `#id` and classes may each be left out (without a name, `box`), and each is a word of its own. A first word that joins them, the 0.1 form `[box#id.card:`, is no longer read: the element keeps its source, is held with its content and children and not drawn, and is reported as `joined-tag` (error) with one fix that writes a space before each `#id` and class (applied by `koma check --write --unsafe` or in the editor). Newly inserted elements, examples and explicit tidying use the standard order; ordinary saving and dragging keep the order that was written.
  - **Attribute values**: in the `key=value` form, the right-hand side is the attribute value. A value's kind (a word, a number, a percentage, a dimension, a value starting with `#`, a string or a list) follows from how it is written, and only a value of a kind may go unquoted (LANG-036). Several values are written as a list in parentheses, `(a, b)` (LANG-037). For lengths, `weight`, `step` and `rotate`, quoting does not change the meaning. For undefined attributes, a quoted number or value with a unit is kept apart as a string. The formatter leaves quotes out only for a value of a kind, when syntax and the value's type and meaning are kept. Inside a double-quoted value, quotes, backslashes and the like are escaped as in JSON. An invalid escape is reported as `bad-value`, the value is not applied, and the source is kept. In a correctly double-quoted string, `[` and `]` are characters of the value and are not counted as brackets of an element or its body.
  - **Lengths and units**: a length attribute carries a unit: `x` and `w` as `%` of the parent's width, `y` and `h` as `%` of its height, or logical pixels `px` (`x=10% w=40%`, `w=240px`). A line's ends `x1`, `y1`, `x2`, `y2` take only `px`. `0` may omit its unit. A number without a unit is reported as `missing-unit`, an unaccepted unit (`mm`, `%` for a line's ends, …) as `bad-unit`, and the attribute has no effect (the source stays as written, and the bracket is still an element even when the value has no effect). `x` and `y` may be negative. `w=0` and `h=0` are reported as `zero-size`.
  - **Parent**: the parent that positions and sizes are measured against is the whole page directly on a page, or else the parent element's content rectangle (inside padding and border). Moving an element into or out of another in the GUI also rewrites its position against the parent's content rectangle as drawn, so it does not move on the page (`px` stays `px`). Writing back keeps the value's unit (`px` stays `px`, `%` stays `%`); new values are `%` to one decimal place. Only an explicit action changes the unit.
  - **Text direction**: the direction of text is the attribute `dir`: `dir=rtl` (right to left) or `dir=ltr` (left to right, the default). Other values are reported as `bad-value` and have no effect.
  - **Unquoted words**: a word without `=` in a tag (like `rtl` in `[box rtl: …]`) is not in the grammar: its source is kept as written, it has no effect, and each is reported as `bare-word` (warning). `rtl` is a bare word too, with no fix offered. A bare word is read as a word of the tag only when the name is a known tag name (LANG-007) or the tag has an `#id` or class, and only before the `:`. Other bracketed lines (`[see figure: 3]`) stay text (LANG-006).
  - **Nesting and indentation**: elements may nest. Openings, one-line elements and standalone closing lines start at the beginning of the line or after the current depth × two spaces; a standalone closing line aligns with the depth of the parent it closes. In a multi-line body, up to the element's depth × two leading spaces are structural and more are kept as body. Explicit tidying adds only the structural spaces a line lacks. Tabs do not count as structural space. To write a bracketed line that is reserved at that position in a deep nest as text, escape it with a backslash or put it in a code fence. Code and math fences and their content are read as Markdown after the same structural indentation is removed, keeping any extra indentation. Notes at the root have no structural indentation and keep their source.
  - **The same attribute twice**: when the same attribute is written twice (`#a` and `id=b`, `.red` and `class=blue`, `x=1% x=2%`), none is removed and `duplicate-attribute` (warning) is reported. The first one takes effect, and the tag's `#id` and `.class` count before `id=` and `class=` wherever they stand. Changing the value rewrites the one in effect, in its own form (`#a` to `#c`). Removing removes every occurrence, so no other value starts to take effect. A new ID or class is written in the tag as a standalone `#id` or `.class`, unless reading it back would not give the same value (it contains `.` or a space, or is empty): then it is written `id="…"` or `class="…"`, and the `#id` or `.class` that would take precedence is removed, so the written value takes effect. An empty value is written as a value; only no value (null) removes. The app (the format panel) and MCP `setAttributes` write with the same writer (`setAttrs`).
  - **Attributes and looks**: attributes say what an element is and where it goes (`x`, `y`, `w`, `h`, `rotate`, a line's ends and `arrow`, `marker`, `#id` and `id=`, `.class` and `class=`, and so on). The look is said by classes and `style`, each in one way. Looks layer as theme, class, then `style`, the later winning. A look written as an attribute (`gap=`, `opacity=`, `color=`, `fill=`, `stroke=` and the like) has no effect, keeps its source as written, is reported as `presentation-attribute` (warning), and when `style` can read the value, one fix moves it there. The app (the format panel, inserting), MCP `setAttributes` and `koma format` never write a look as an attribute.
  - **The language's attributes and the user's**: an attribute whose name has no prefix belongs to the language. Users who want attributes of their own add `data-` (`[box data-source=fig3: …]`). A `data-` attribute stays in the source, has no effect, and is not reported. An unprefixed attribute the language does not have (other than the name of a look) has no effect, keeps its source as written, and is reported as `unknown-attribute` (warning). Reordering (FMT-009) puts it after the language's attributes. A line runs from end to end, so `h` has no effect on it and is reported as `line-no-height` (warning).
  - **Look classes**: styles (THM-008) are classes: `[box .tint: …]`, `[box .fill: …]`, `[box .outline: …]`, `[box .bar: …]`, `[box .card: …]`. Callouts and shapes take the same classes. The look classes (`tint`, `fill`, `outline`, `bar`, `card`) are drawn by the theme. No class changes content, placement or reading order. A class whose name is not in the theme stays in the source, for the theme's or the document's CSS to draw. To split across or down, write `[col:]` and `[row:]` (LANG-023).
  - **`style`**: `style="color: red; border-width: 2px"` holds CSS declarations for that element; placement is decided by `x`, `y`, `w`, `h`. These declarations of appearance may be used: `align-content`, `background-color`, `border-color`, `border-style`, `border-width`, the per-side lines `border-top`, `border-right`, `border-bottom`, `border-left` with their `-width`, `-color` and `-style` (for example `style="border-bottom: 2px solid #2d287f"`), `border-radius`, `box-shadow`, `color`, `font-family`, `font-size`, `font-style`, `font-weight`, `gap` (between split areas, LANG-023; in an element without a split, between its direct children, LANG-033), `letter-spacing`, `line-height`, `opacity`, `padding` (FP-017) and the per-side `padding-top`, `padding-right`, `padding-bottom`, `padding-left` (a length or percentage like one side of `padding`; other values are `bad-value`; with `padding`, the one written later wins, as in `style="padding: 8px; padding-left: 32px"`), `stroke-dasharray` and `stroke-width` (a line's dashes and width, INS-004), `text-align`, `text-decoration-line` (strike-through of the whole element, FP-025), `text-spacing-trim` (the space of full-width brackets at line ends; CSS Text 4 values, THM-020), the arrow-head variables `--head-start` and `--head-end` (`triangle`, `stealth`, `open`, `dot`, `diamond`) and `--head-size`, `--head-start-size`, `--head-end-size` (`sm`, `md`, `lg`, INS-011), and the face of the math inside, `--math-font` (`fira`, `stix2`, `newcm`, RND-003), where the innermost wins. Other values of these variables are `bad-value`. Values that load outside resources and unsupported declarations are not applied, give a warning, and keep their source. A theme's shared CSS and ordinary `var()` work too. Precedence follows the ordinary CSS cascade.
    - Per-side lines: no new attribute or class is added; they are written with their CSS names in `style`. A theme's CSS can hold the same declarations (`title { border-bottom: 2px solid #2d287f; }`). HTML and PDF draw them as the browser does. A side line takes inner space like a full border, as on an element with a surface (THM-008). PowerPoint writes four sides of the same width and colour as the shape's outline, a left side alone as a left band, and otherwise each side as a thin rectangle filled at the line's width along the inside of the frame (rotated with the element). Sides that are not solid (dashed, dotted, double and so on) are reported before export, which stops. On a rounded element, side lines are straight bands without the rounding. The `border` shorthand is not supported.
  - **Rotation**: an element on a page that has no child elements and is not the footer can be rotated in degrees, as `[box x=10% y=20% rotate=30: Example]`; quoting does not change the meaning. Rotating the footer, a nested element or an element with children is not supported: the source is kept, reported, and not applied when drawing. HTML, PDF and the PowerPoint output that supports it show the rotation.
  - **Steps**: the common attribute `step` (FMT-016): `[box step=1: text]`, `[col step=2: text]`, `[row step=2: text]`. Only a safe integer of 1 or more is valid; an invalid value is reported as a `bad-value` warning, keeps its source, and is ignored as a step. A nested element's step is the largest of its own and its ancestors'; a child without one inherits its parent's. A `[group:]` takes `step` too, and counts as an ancestor of what it holds (LANG-027). There is no attribute syntax for a standalone Markdown paragraph; `step-items` on the element that holds it shows its blocks and list items one at a time (LANG-045).
  - **Shapes and lines**: a rectangle or an ellipse is written `shape` with `type=rect|ellipse` and `x`, `y`, `w`, `h`; a rectangle's rounded corners are `radius` (LANG-041). A freely placed line is written `line` with `x1`, `y1`, `x2`, `y2` in logical px, with `arrow` left out or `start`, `end` or `both` (INS-004). A line through three or more points is written `points=((x, y), (x, y), …)`: each point is a list `(x, y)` of unitless logical px, and there are two points or more (LANG-037). `.smooth` makes it a curve through the points (INS-015).
  - **Math, code and diagrams**: to place them on their own, write `[math: x^2]`, `[code language=python: print(1)]` and `[diagram: graph LR; A --> B]`. Their bodies are read as TeX, code in the named language and Mermaid, and are never converted as Markdown (how each element reads its body: LANG-035). Code without `lang` has no language. `$…$`, `$$…$$` and code fences in text work as well.
    - Each line of a multi-line body is written at least two spaces deeper than the element; after the structural indentation is removed, the remaining indentation and characters are the body. The closing `]` stands on its own line at the opening's depth. An indented `]`, `---` or `;` inside is body text. A missing close is reported, and never takes in the next page or an unindented element. In the one-line form, the last `]` closes and earlier brackets are body text.
    - Standalone math, code and diagrams share placement and selection. A theme's custom tag that `extends` them is not supported: it is reported, and the source is kept.
  - **Figures**: write `[figure:`, on the next line the picture `[image src="assets/result.svg" alt="Line chart of the measurements":]`, then the caption, and close with `]`. A picture without a caption is written as `[image src="…" alt="…":]` alone (LANG-034). `src` follows the same path and safety rules as other image references, `alt` is the image's alternative text, and the text of the figure's body outside what it shows is the caption in Markdown. `alt` may be left out, and nothing is reported; a decorative image has `alt=""`. An empty `[figure:]` is kept as an unfilled field of a new page; a caption alone or an empty `src` is reported as a missing reference. A figure goes in the theme's figure slot if there is one, else in the body's flow; coordinates written in the document take precedence.
    - Size: a figure with a height written scales its image, keeping the aspect ratio, within its frame less the caption's area. A figure with only a width written fits its image to that width, keeping the aspect ratio. A figure with neither takes all the space left in its parent as its area and fits its image there in the same way as a figure with a height. Several such figures in one parent share what is left equally. The caption is part of the figure's area. When the parent has no height of its own (inside an element that grows with its content), or the figure is placed with `x` and `y` and no size, the image is drawn at its natural size. A parent has a height of its own in the page's flow, in a layout frame, in a `[col:]` or `[row:]` area (when the parent holding it has a height), and when `h` is written.
    - Picture-only paragraphs: a paragraph holding only `![…](…)` on its line is drawn the same way, as a figure without a caption. Directly in a parent with a height, it takes all the space left as its area, fits the picture there keeping its aspect ratio, and shares what is left equally with the other figures and picture-only paragraphs of that parent. A run of pictures written directly on a page is drawn the same way, as figures in the page's flow. A picture-only element placed with `x` and `y`, and a picture inside an element that grows with its content, are drawn at their natural size (the placed element's width).
    - Caption: picture and caption are one group, the caption always right under the picture, with the theme's caption gap between them. A figure with only a width written is as high as the fitted picture plus the caption, and its text is not shrunk (LANG-009). When the frame is taller than the group, the group sits at the top by default, centred across. `align-content` in the figure's `style` (`start`, `center`, `end`, also with `safe`) puts the group at the top, middle or bottom of the frame. HTML, PDF, images, PowerPoint, editing and drawing (LYT-005) all use the same place. PowerPoint too keeps the position and proportions of the image as shown.
    - Resources: a figure's resources are dependencies when saving, packing and exporting, like other images. HTML uses `figure`, `img` and `figcaption`.
    - Cropping: `crop=(top, right, bottom, left)` on `[image:]` is how much to cut from each side of the original image (the order of CSS `inset()`, all four written; values are `%` or `0`, LANG-037). The aspect ratio of what remains becomes the image's, and the frame's size (`w`, `h`, a column's width) is decided as it would be anyway. The original image file is never changed. An unreadable value is reported as `bad-value` (`crop`), and the image is drawn uncropped. A cropped image fits its frame by the same rules as an uncropped image of the remaining size (whether the figure has `h`, a position, no size, is alone in a column, or stands in a row). Only the inside of the frame is drawn: the cut parts are not drawn and the page does not move (a page clips its content and never scrolls). A PDF page used as a figure is cropped the same way. HTML and PDF are as drawn; PowerPoint places the whole image and crops it to the same area (`srcRect`). A PDF page goes in as a figure of the remaining part only.
  - **CSV and TSV tables**: write `[table src="assets/results.csv": Results]`. `.tsv` is separated by tabs, anything else by commas. The body is a Markdown caption. CSV cells are plain text, never read as elements, Markdown or math. The first row is the column headings. UTF-8 (with or without a byte order mark), commas, double quotes, doubled quotes and line breaks inside quotes are read; a row with a different number of columns loses nothing, is padded with empty cells, and gives a warning. Invalid quoting or UTF-8, missing files and files over the limit never produce an incomplete table. `widths=(1, 3, 2)` on `[table:]` is the ratio of column widths; for a Markdown table, wrap just the table in `[table widths=…:` … `]` without `src` (TBL-007).
    - A table's `src` is limited to a relative `.csv` or `.tsv` path inside the document's folder, and only referenced files are read. Nothing is written to files and no formula is evaluated. The file is read again when presenting or exporting starts. A package includes the referenced CSV; when it cannot be read, no incomplete package is made.
  - **Notes**: Markdown attached to a page and never shown to the audience. They open with `"""` directly on a page and close with a line of the same characters alone. The opening line may hold `key=value` attributes in the form of an element's tag. None is defined: each is kept and reported as unknown, including the retired `speak`, whose block is now read like any other. Several notes are joined in order with a blank line between. A slide app uses them as speaker notes. They are not tied to the next element. The recommended form puts one blank line before the opening `"""` line and one after the closing `"""` line, like `+++` and `---` (none inside at the start or end, and none at the start or end of the file). Tidying and the app write notes in this form (LANG-019). Reading is the same without the blank lines.
    - Within notes, double brackets mark what is not said. On one line, `[[Point to the figure]]` is a stage direction in plain words: seconds such as `[[look here about 10s]]` are only words, never a pause. As the one rehearsal cue inside double brackets, `[[>]]` or `[[> Reveal the graph]]` (a `>` alone, or `>` followed by horizontal whitespace and an optional plain-language direction) advances one presentation build step during Read Aloud (PRS-011) and renders to the speaker as a step cue that follows the presentation (PRS-002), and on paper as `[▸]` or `[▸ Reveal the graph]`; a `>` without following whitespace such as `[[>0.99]]` remains an ordinary stage direction. Plain stage directions show quietly in single brackets (`[Point to the figure]`); PowerPoint's speaker notes do the same. Speech skips both. Empty brackets, `\[[` and the same text inside a code span or fence are literal, and the page outside notes never reads double brackets. The former `[…]{speak=false}` and `[…]{pause=…}` are plain text.
    - In the recommended form, put one ASCII space between a stage direction and the text on either side of it. At the start or end of a line, only the side with text needs a space. For example, `Clap once. [[Wait for the echo]] Then listen.` Both spaced and unspaced directions are recognized. Tidying preserves the author's spaces (LANG-019).
    - For more than a line, a line of `[[` alone in column 0 opens an unspoken block and a line of `]]` alone in column 0 closes it; spaces after either mark are allowed. Without `]]` the block runs to the end of the notes. The recommended form indents the lines between by two spaces, as Koma indents structure; that indent, up to two spaces shared by every written line, is not part of the content, so unindented lines read the same. The content is Markdown (lists, emphasis, math, blank lines), shown to the speaker as a quiet block, kept in PowerPoint's speaker notes as a quiet memo, and left out of speech and measured speech time. `[[` and `]]` inside a code or math fence, or indented, are text. Tidying keeps the block as written.

    ```koma
    [title: Why echoes fade]

    """
    Pop the balloon first. [[Point at the window]]

    [[
      If someone asks:

      - *Why does it fade?* Each wall keeps a little.
      - Keep a spare balloon nearby.
    ]]
    """

    +++
    ```

    - A `---` inside closed notes is kept as part of their Markdown and is not a page break. A `;` at the start of a notes line is a comment, shown neither in the presenter view nor in PowerPoint's speaker notes (LANG-003). Quotes and marks inside code and math fences belong to the fence. Notes end at a `"""` outside any code or math fence that closes. An unfinished fence in the text is not mistaken for unclosed notes.
    - When notes do not close, reading recovers at the first page break at the root outside a fence, or at the end, and reports `unclosed-notes` (error). The text up to there is isolated from the audience and kept. Empty notes are allowed.
    - The `.koma` file, the presenter view and PowerPoint's speaker notes carry the notes on purpose. The audience's HTML, PDF, slides and thumbnails never carry their text, not even in hidden elements or attributes. Diagnostics never copy it. The older form and unclosed notes fail `koma check` and `koma format`, and `koma export` refuses before writing output.

      - Test: E2E covers a wide image inside a tall frame, image and caption offsets, all three `align-content` settings, Properties panel alignment, and PowerPoint image and caption positions.
      - Test: Unit tests check that line and corner styling moves to the image frame and keeps borderless figures intact. E2E checks column, explicitly sized, and cropped figures across canvas, HTML, PDF, and PowerPoint. Lines stay inside the picture and captions outside below.
      - Test: Unit tests cover crop parsing, invalid values, writes, and removal. E2E checks double-click then Enter, single-step Undo, cancel from the menu, crop removal, PowerPoint `srcRect`, and bounded rendering on canvas, thumbnails, presentation, reopening, phones, HTML, and PDF for the different sized or positioned figure cases. Consecutive edge crops, Undo and Redo preserve page geometry. The PDF figure case is also covered.
  - **Memos**: a `:::` line with attributes directly on a page opens a memo for the author, which no output shows (LANG-048).
  - App: Select a figure to change the reference, alt text, or file. Changes write to its `[image:]` (LANG-034). Add a blank one-line caption from formatting controls. Edit existing captions on canvas or in source. The Properties panel uses the same vertical alignment control as boxes.
  - App: Canvas cells of a CSV-backed table are read-only. Edit its caption normally, and use formatting controls to change the source or reread CSV.
  - App: Choosing border sides in the Properties panel writes one length if all sides match or four if they differ, for example `border-width: 0 0 2px 0` (FP-021).
  - App: Rotation handles and the numeric field write the same attribute. Returning to zero removes it.
  - App: Source colouring uses the same stage-direction and unspoken-block delimiters, recedes their content beside spoken text, and preserves escapes, code and math as literal source (LANG-018).
  - App: KomaDocs' source pane specification covers indentation, GUI moves and duplication, and notes editing. The edit preview can change notes while keeping their content isolated.
  - App: Start cropping by double-clicking a selected figure's image or choosing Crop from its context menu. Move frame edges and corners to choose what remains. Drag inside to position the image, or use its corners to resize. Enter or clicking outside writes `crop` to the figure's `[image:]`. Escape cancels. Remove Crop clears the attribute. Each edit takes one Undo.
  - Test: Unit tests cover both forms, tag parsing, nesting, duplicate attributes, app and CLI agreement, `bare-word` with no fix for `rtl`, and `dir=rtl` and `dir=ltr`.
  - Principle: Reuse the CSS colour term `tint` for a pale background. THM-008 describes migrating `soft` with a notice and `koma format --write`. 4 (one way): a tag's name, `#id` and classes have one spelling, as separate words, so the canvas, tidying, agents and people write and find the same form; `joined-tag` and its fix carry 0.1 text over.
- **LANG-048 (agreed)** A memo is a note for the author placed on a page, which no audience view or export shows; the presenter alone may see and change it in Presenter View.

  **How to write**

  Open with `:::` and `key=value` attributes in column 0 on a page, write the text on the lines after it, and close with a line of `:::` alone. `x` and `y` place the memo, and `w` and `h` size it.

  ```koma
  [title: Results]

  ::: x=64% y=18% w=28%
  Check the units on the axis.
  :::
  ```

  **Details**

  - Attributes: `x` and `y` are `%` of the page or `px`, and may be negative or beyond 100% to place the memo on the pasteboard around the page; a missing one is `0`. `w` and `h` are optional positive lengths of the same kinds. Without `w` the editor gives the memo its default width, and without `h` it is as tall as its text. `collapsed` set to `true` folds it to a pin; `false` is the default. Another attribute is kept and reported as `unknown-memo-attribute` (warning). An unreadable value is reported as `bad-value` (warning), and the default applies. Later attributes, such as a colour, are added in the same form.
  - Text: kept as written, and not read as elements, settings or notes. A `+++` in column 0 still breaks the page (LANG-003). A line of the text that would close the memo or break the page is written with a leading `\`, which is not part of the text.
  - Drawn as a sticky note's light Markdown in the editor and Presenter View: paragraphs with their line breaks, `-`, `*` and `1.` lists, `- [ ]` and `- [x]` tasks, `**bold**`, `*italic*`, `~~struck~~` words, `` `code` ``, `http:` and `https:` links written as `[words](url)` or bare, and TeX math as `$…$` and `$$…$$` drawn by the shared math renderer (RND-003). A price such as `$100` stays text. Headings, images, tables, fenced code, Koma elements and raw HTML stay the literal text they were written as. Drawing never changes the text.
  - A memo that does not close ends at the next page break or the end of the file, keeps its text and is reported as `unclosed-memo` (error).
  - Only a `:::` line followed by attributes and nothing else opens a memo. A bare `:::` and `::: name` keep `misplaced-scoped-block` and `unsupported-declaration` (LANG-002) in the preamble and on a page. An indented `:::` inside an element is text.
  - A memo belongs to its page and takes no part in its layout, flow, reading order, notes or footnotes. The audience view, the phone's mirror and practice views, HTML, PDF, PowerPoint, images, video and thumbnails never draw it or carry its text. Presenter View draws a page's memos over its current slide only when the presenter shows them, and changes them as the editor's canvas does (PRS-002). The Koma AST has a `memo` node (KAST-001). The resolved page lists its memos with their place and text, which only the editor's canvas and the agent tools read (MCP-004).
  - Tidying keeps a memo's lines as written and puts one blank line before and after a closed memo, as for notes (LANG-019).

  - App: INS-019.
  - Test: Unit tests cover reading, attributes, diagnostics, the AST node, recovery, highlighting, tidying, escaping, writers and round trips, and the light Markdown: each supported mark, tasks in LF and CRLF, math beside prices, refused link schemes and the literal exclusions. E2E checks the drawn marks and math, that the audience view, HTML, PDF and PowerPoint carry no memo, and that Presenter View shows one only when asked.
  - Principle: 5 (one sentence) and 1 (standards). One rule keeps memos out of every output, as notes are kept from the audience. The memo reuses the reserved `:::` mark and the element attribute form (`x`, `y`, `w`, `h`) rather than adding a notation.

- **LANG-005 (agreed)** A colon separates an element's tag from its content, and a tag always ends with `:`.

  **How to write**

  Before the `:` is the tag, after it the content: `[box .tint x=5% y=8%: content]`, `[title: let x = 5]`. An element without content still has its `:` and closes with `:]` (`[title:]`). When a tag is long, continue its attributes on lines two spaces deeper than the opening line, and put the `:` right after the last attribute or on its own line at the depth of the attribute lines.

  ```koma
  [box
    .card
    x=10%
    w=40%
    :
    content
  ]
  ```

  **Details**

  - The `:` may be attached to the tag's last word or stand apart.
  - An attribute continuation line contains one or more attributes in the `#id`, `.class` or `key=value` form. An attribute value is never broken across lines. The body starts after the `:`. Tidying puts one attribute per line and the `:` on its own line.
  - Elements without content: `[title:]`, `[box .card:]`, `[title x=5%:]`. A multi-line element's tag ends with `:` too. A tag without `:` is not an element (LANG-006).
  - A line with a word that cannot be read as a tag (`[title Koma]`) is not an element. If the name is a known tag name, it is reported as `missing-colon` with one fix that adds `:` after the name. The line is a half-made element: it is not drawn, and is not put in a bare-text box (LANG-008). To draw it as text, start it with `\`. Everything after the name is never read as content.
  - In a one-line element, at most one space right after the `:` is syntax; further leading spaces and trailing spaces of the body are body, kept and shown. `[label:text]` without a space is valid. The body of `[label: text]` is `text`; that of `[label:  text]` starts with one space. A colon inside an attribute value, as in a URL, is not this boundary.

  - GUI: Help, examples, and GUI-created elements use this form. The [standard form](language-source.md#round-trip-and-selection-identity) covers the colon when the GUI adds attributes.
  - Test: Unit tests cover one- and multi-line forms with and without a colon, empty elements, literal lines and `missing-colon` fixes, backslash handling, attribute insertion, and output from the GUI and CLI.
  - Principle: Reuse the CSS colour term `tint` for a pale background. THM-008 describes migrating `soft` with a notice and `koma format --write`.
- **LANG-006 (agreed)** A bracketed line is read as an element only in set forms; any other bracketed line stays text.

  **How to write**

  To make an element, end the tag with `:` (`[title: content]`, `[box .card:]`). A bracketed line without `:`, such as a name alone (`[1]`, `[NOTE]`, `[Note this matters]`), is drawn as text (for the exceptions, see element-shaped lines below). To draw a line shaped like an element as text, start it with `\` (`\[theorem: literal]`).

  **Details**

  - **One-line form**: a line whose tag ends with `:` is an element. A line without `:` is text (`[1]`, `[NOTE]`, `[title:]`, `[box:]`, `[TODO]`, `[Note this matters]`).
  - **Multi-line form**: the tag has the form of LANG-004, ends with `:`, and has a matching line of `]` alone.
  - **Element-shaped lines** (`missing-colon`): lines without `:` that are one of these. (a) One-line, readable as a tag, with an attribute after the name (including an assignment whose value is invalid and has no effect): `[box #memo]`, `[box .card x=5%]`. (b) One-line, a known tag name (LANG-007) followed by a word that is not an attribute: `[title Koma]`. (c) Multi-line, an opening line with a LANG-004 tag and a matching line of `]` alone: `[box x=10%` … `]`. These are not drawn, are not put in a bare-text box (LANG-008), and are reported as `missing-colon` (error) with one fix that adds `:` (at the end of the tag for (a) and (c), after the name for (b)). For (c), the lines and child elements inside are held back with it.
  - **Lines with a name alone**: `[title]` and `[NOTE]` are not (a) and are drawn as text. They are reported only when the name is known: a built-in tag name (LANG-007), or a tag name or layout frame name of the theme in use (THM-011), is taken as a forgotten `:` and reported as `name-without-colon` (note). Other names (`[AM1]`, `[TODO]`, `[1]`, a definition-list term on its line) report nothing. Tidying leaves these lines as written and never adds `:`.
  - **Elements with an unknown name**: `[theorem: content]` and `[theorem:` / `content` / `]` are both elements, keeping their source, range and children. Names are resolved when drawing. A name that is neither built in (LANG-007) nor a tag or frame name defined by the theme in use (THM-011) is an `unknown-tag` error, shown with its line number and range, and the element's content is drawn where it is written, in the flow, as a plain `[box:]` with no placement or style (directly on a page, the same as bare text, LANG-008). Neither the name nor the tag's attributes take effect, and it does not go into that name's frame. Child elements and footnotes are drawn as inside a `[box:]`. Only `[notes: …]` draws its content on no page (speaker notes are written in `"""` blocks, LANG-004). Once the name is fixed or the definition is loaded, it is an ordinary element. The canvas, HTML, PDF, PowerPoint and image output all draw it the same way. An unknown element alone never makes the export of the whole document fail.
  - **The command line**: a check without a browser reads `theme.koma` in the document's folder to know the names; only when the theme cannot be read does it report a pending name with a theme reference as `theme-tag-unchecked` instead (CLI-003). `koma check` and `koma lint` report `unknown-tag` as an error and exit with 1. The CLI returns the diagnostics of the tree actually resolved.
  - **Elements without a close**: the search for a close never crosses a `+++` in column 0. When no close is found, the opening line keeps its source, is reported as `unclosed-element`, and reading recovers on the next page. That line, and directly on a page what follows it to the end of the page, are not drawn, being the content of an element without a close (LANG-008).
  - **Keeping a line as text**: when a line meant as text is read as an element (`unknown-tag` and `missing-colon` for `[Note: …]`), the message says that a leading `\` keeps it as text. A `\` at the start of a line stops it being read as an element or a list item. `[docs](https://example.com)`, images, footnotes, `[0, 1)` and `[[wiki]]` keep their Markdown meaning; no name is guessed into an element. A line of a reserved form meant as text is written `\[theorem: literal]` or in a code fence.

  - App: An unknown element's fallback box cannot be selected or moved on the canvas. It can be repaired in source.
  - Test: Unit tests cover bibliographic markers, name-only lines for known names, theme tags and slots, definition terms, checkboxes, half-open ranges, Obsidian-style links, unclosed elements, colon-free element-shaped lines, and the literal backslash recommendation.

  Principle: The tag-ending marker distinguishes uses of square brackets. Preserve lines the parser cannot read.

- **LANG-027 (agreed)** A group is a container that only makes its elements belong together, with no position, size or look of its own.

  **How to write**

  Open with a `[group:` line, list the elements to gather one level deeper, and close with a line of `]` alone. The tag takes only an `#id`, classes, `step` and `step-effect`.

  **Details**

  - The elements inside are read and drawn as they would be without the group. A positioned element keeps its position relative to the group's parent (LANG-004), a flowing element flows in the parent's flow, and a frame element (`[title:]` and the like) goes into the layout's frame. Text inside reads as if written in the group's parent (directly on a page, bare text, LANG-008). The group's opening and closing lines break a run of bare text, like any element's lines. Otherwise, wrapping elements in a group or unwrapping them does not change what is drawn.
  - Any element may go inside: frame elements, positioned elements, flowing elements, `[col:]` and `[row:]`, other `[group:]`s. Nesting has no depth limit. `[col:]` and `[row:]` splits (LANG-023) are counted from outside the group: a `[col:]` wrapped in a group joins the same split as the `[col:]` beside it.
  - `step` (FMT-016) and `step-effect` (LANG-045) on a group count for everything inside it as an ancestor's would: each element inside takes the largest of its own step and the group's, and the nearest effect. Text written directly in the group also takes the group's step. `[group step=1: …]` reveals what it holds as writing `step=1` on each element would. Ungrouping a group with `step` or `step-effect` carries them onto each direct child element or nested group that does not already override them (lifting any earlier step to the group's so every child keeps its effective step and entrance effect), in one Undo step. An invalid value is reported as `bad-value` and ignored.
  - Attributes other than the `#id`, classes, `step` and `step-effect` keep their source, have no effect, and are each reported as `group-attribute` (warning). A group with nothing inside (including one of only blank lines and comments) is reported as `empty-group` (warning) and kept. A group without `:` is held back with its content as `missing-colon`, like any element (LANG-006).
  - Its extent is the rectangle around its elements as drawn (a rotated element as rotated), never written in the source. Stacking order is source order (an element with `z` follows RND-009). Reading order (LANG-017) and footnotes (LANG-024) belong to each element inside, and so do steps (FMT-016), with the group's own step and effect counting as an ancestor's.
  - HTML, PDF and images draw as without the group. Tidying indents it like other containers (LANG-019).

  - GUI: A group is one source unit. Reordering it moves the entire group, and ordering its children remains local to the group (LAY-017).
  - PowerPoint: Export children without a group wrapper.
  - Test: Unit and property tests cover parse, format, diagnostics, three line-ending forms, unchanged interpretation and HTML when wrapping or unwrapping, and byte-exact restoration of a moved group with a rotated child. E2E covers grouping, ungrouping, moving, resizing, entering, undoing, reordering, and stable bounds after moving, reselecting, or reopening a group containing a rotated child.
  - Principle: `[group:]` is a container without its own position or appearance. It keeps the placement rules of its children.
- **LANG-028 (agreed)** A callout, `[callout: …]`, is a box with a marker column on the left and a content column on the right.

  **How to write**

  Write `[callout marker="⚠": content]`. `marker=` takes one emoji or symbol; without it, the marker is 💡. A callout takes the same attributes as a box.

  **Details**

  - The marker is drawn at the top of the left column. All content (paragraphs, lists, math, nested elements) flows in the right column and never wraps under the marker.
  - The marker is written `marker=`: one emoji, one symbol (⇒ ∴ ※ ✔ ⚠ ⓘ and the like: one character that is neither a letter nor a digit), or `none`. Without it, 💡.
    - Emoji and symbols are drawn a little larger than the text (1.25 times). A symbol takes the box's text colour; an emoji keeps its own colours. What a reader sees as one character (one grapheme, such as a skin tone or a flag) counts as one.
    - Text (any value that is not one emoji or symbol: two or more characters, or one letter or digit, such as `marker=Cost`) is not a marker. It keeps its source, 💡 is drawn, and it is reported as `text-marker` (warning). The fix is to choose an emoji or symbol, or to write a text heading as a definition list (LANG-030).
    - `marker=none` draws neither marker nor column; the content starts at the inner padding.
    - An empty value or one with a line break is reported with the general attribute warning `bad-value`, keeps its source, and 💡 is drawn.
  - The class `badge` has no special meaning. Like any class it stays in the source, changes nothing unless the theme's or document's CSS defines it, and is not reported.
  - The column is as wide as a symbol (`1.25em`), with `0.5em` (of the body text size) between marker and content. Every marker has the same width, so consecutive callouts align their content's left edge. When the marker column is wider than a quarter of the callout's inner width (between its left and right padding, including the column), `koma check --layout` reports `long-marker` (warning) with the percentage of the width the marker takes.
    - With `padding` written in `style`, the marker column is still taken inside that padding: the left padding is the written one plus the column (`padding: 0` puts the marker at the box's left edge). The marker never leaves the box. Editing, drawing and PowerPoint agree.
  - The content flows from the top with equal top and bottom inner padding (THM-008). In a frame taller than its content (with `h` written, or stretched to a column's height), it remains at the top; an explicit `align-content: center` or `end` in `style` overrides this and centers or ends the content. The marker aligns with the content's first line (the first even when there are several), and its line is as high as one line of body text, so the marker and line 1 stay together while later lines remain in the right column. Editing and drawing put it in the same place (LYT-005).
  - A callout without a style class (THM-008) is drawn `tint`. It takes the same attributes as a box, can go wherever a box can, and nests.
  - `[box:]` has no marker. A `marker=` on a box keeps its source, draws nothing, and is not reported.
  - Tidying indents it like other containers (LANG-019). HTML, PDF and images draw it as the screen does.

  - PowerPoint: Place the marker in a small text box at the upper left and the content to its right, both top-aligned by default. Export an explicit `align-content: center` or `end` as centered or bottom-aligned content.
  - GUI: Insert Callout places an empty callout without overlapping other elements and begins editing it on the canvas (INS-001). A selected callout shows the icon field first in its Properties section. The canvas marker and Properties field open the same chooser (FP-018).
  - Test: Unit tests cover parsing, formatting, diagnostics and line endings, marker values and types, `none`, the text-marker warning with 💡, lack of a finding for `badge` and a box's `marker=`, and uniform marker column widths. E2E checks insertion and typing beside the selected marker, Escape retaining selection, no overlaps, editor and drawing alignment within 1 px, text marker fallback and warning, no column for `none`, alignment across stacked callouts, and PowerPoint marker placement and vertical alignment with equal margins, fixed height, and the first content line.
  - Principle: Reuse the CSS colour term `tint` for a pale background. THM-008 describes migrating `soft` with a notice and `koma format --write`.
- **LANG-031 (agreed)** A curve is an element for pulses and envelopes that draws the values of a formula `f` in its box, and has no fixed shapes (`shape=`) or carrier attributes (`carrier=`).

  **How to write**

  Write the formula in `f`, and place the box with `x`, `y`, `w` and `h` as for any element. A curve has no content (`:]`). `domain=` gives the horizontal range and `range=` the vertical one; arrows are `arrow=`, as on lines. Formulas used often can be named and defined under `functions:` in the document's settings.

  ```koma
  [curve x=10% y=20% w=30% h=10% f="sin(2*pi*6*t) * 0.5*(1-cos(2*pi*t))" arrow=end:]
  ```

  **Details**

  - The horizontal range is given as a list of the left and right ends, as `domain=(-pi, pi)` (LANG-037). Each end is a finite constant expression. Without it, 0 to 1. An invalid end, or two equal ends, is reported as `bad-value` (`domain`), nothing is drawn, and the source is kept. `x=` and the like place the box as for any element.
  - The left side of `f="x -> sin(x)"` is the input variable, local to the formula. Without it, `x` and, for compatibility, `t` both name the horizontal value. Vertically, −1 is at the bottom of the box and 1 at the top by default; `range=(0, 1)` (a list of the bottom and top, each a constant expression as an end of `domain` is) changes that. To show the amplitude as it is, the range never adapts to the values; values outside it are drawn outside the box. A `range` that is not two finite values, or two equal ones, is reported as `bad-value` (`range`) and nothing is drawn.
  - A curve without `h` is a quarter as high as it is wide.
  - Formulas: numbers (`2`, `0.5`, `1e-3`), the input variable, `pi`, `e`, `+ - * / ^`, unary minus, parentheses and function calls. `^` binds tighter than unary minus and associates to the right (`-2^2` is −4, `2^3^2` is 2⁹). Multiplication cannot be left out (`2t` does not read). Built-in functions: `sin cos tan asin acos atan atan2 sinh cosh tanh exp log log10 sqrt abs sign floor ceil round min max mod erf erfc sinc gamma step`. `log` is the natural logarithm, `sinc(x)` is sin(x)/x (`sinc(0)` is 1; not divided by π), `step(x)` is the Heaviside step (1 for `x` ≥ 0, 0 below), `mod(a, b)` takes the sign of `b`, `round` rounds halves up, and `min` and `max` take two or more arguments. `erf` and `erfc` use the Numerical Recipes approximation (error below 1.2×10⁻⁷), and `gamma` the Lanczos approximation with the reflection formula, with no value at 0 or negative integers. The app reads formulas itself, with neither `eval` nor a library.
  - Defining functions: under `functions:` in the document's settings (`===`), list `name(arguments, …): expression`. A theme's settings (`===`) may hold them too; for the same name, the document's wins. A function has one or more arguments; its name starts with a letter followed by letters, digits or `_`. Definitions may call other definitions. A definition that calls itself directly or through others (recursion), takes the name of a built-in function, `pi` or `e`, cannot be read, or uses a name that is not an argument (inside a function, `t` is usable only when written as an argument) is reported on the `functions:` line as `bad-value` (`functions`, with the definition's head and the reason), and only that definition is unused. `functions:` in page settings (`---`) is `setting-out-of-scope`.

    ```koma
    ===
    functions:
      rc(t): 0.5*(1-cos(2*pi*t))
      drive(t): rc(t)*sin(2*pi*6*t)
    ===

    [curve x=10% y=30% w=40% h=20% f="drive(t)" arrow=end:]
    ```

  - When `f` cannot be read, uses an unknown name, or calls with the wrong number of arguments, it is reported as `bad-value` (`f`, naming an unknown name; for `pulse`, the screen says “The formula uses pulse, which is not defined”), and nothing is drawn; the source is kept.
  - Drawing: the formula is evaluated at about one point per px of the box's width (at least 2, at most 2000) and the points are joined. A point whose value is not a finite number (`sqrt(-1)`, `1/0`, a pole) breaks the line, which starts again at the next finite point. Once on the page, points are taken again at the drawn size (a nested curve, a size in `%`).
  - Heads and look are those of lines (INS-004, INS-011): `arrow=start|end|both`, the head-shape classes and `--head-start`, `--head-end`, sizes such as `--head-size`. A triangle's tip is at the curve's end; the point one head-length back along the curve is the centre of its base, and the line stops there. The triangle points from the centre of its base to the tip, with butt line caps. An open head follows the end's direction; dots and diamonds are centred on the end. Colour, width and dashes take the same classes as lines (`.accent`, `.muted`, `.thick`, `.dashed`) and `style` (`stroke-width`, `stroke-dasharray`).
  - Fill: `fill=` shades the area between the curve and a horizontal baseline, drawn behind the line. It takes a colour role (`primary`, `secondary`) or a CSS colour (a name, `#2563eb`, `#2563eb33`, `rgba(37, 99, 235, 0.18)`, `hsl(…)`); `fill-opacity=` (0 to 1) fades it further. `baseline=` is a finite constant expression on the vertical scale; without it, the baseline is 0 when 0 is inside `range`, else the bottom of `range`. Each run of the curve is filled on its own, closed straight down (or up) to the baseline at its first and last points. `stroke=` set to `none` draws the fill alone, with no line and no heads; a line width of 0 (`style="stroke-width: 0"`) draws no line either. A `fill`, `fill-opacity` or `baseline` that cannot be read (a `baseline` that is not finite or not constant) is reported as `bad-value` (`fill`, `fill-opacity`, `baseline`) and no fill is drawn; a `stroke` other than `none` is `bad-value` (`stroke`). The curve itself is still drawn. On a curve these four are its own attributes, not looks (LANG-004); built-in `min` and `max` shade where curves overlap.

    ```koma
    ===
    functions:
      g(x, m): exp(-((x - m) / 8)^2)
    ===

    [curve x=10% y=40% w=40% h=12% f="g(x, 35)" domain=(0, 100) range=(0, 1) fill="rgba(37,99,235,0.18)":]
    [curve x=10% y=40% w=40% h=12% f="g(x, 55)" domain=(0, 100) range=(0, 1) fill="rgba(37,99,235,0.18)":]
    [curve x=10% y=40% w=40% h=12% f="min(g(x, 35), g(x, 55))" domain=(0, 100) range=(0, 1) fill="rgba(220,38,38,0.32)" stroke=none:]
    ```

  - HTML and PDF draw an SVG path, the fill as a path of its own under the line.

  - GUI: Double-clicking the canvas curve or pressing Enter on selection leaves its body editor closed. Edit the formula in Properties or source. Move and resize the curve like a box: the formula is drawn again at the dragged size, and the write keeps its units and other attributes. A curve has no points or label of its own; a curve through points is a `.smooth` line (INS-015). With one curve selected, Properties starts with the one-line `f` field and horizontal and vertical endpoints, then offers the line's arrows, heads, colour, style, and weight. Every write is one undoable edit. Invalid formulas stay in source and are reported.
  - PowerPoint: Export a freeform shape (`a:custGeom`) with a new `a:moveTo` at each gap and arrowheads as `a:headEnd` and `a:tailEnd`. Use a straight final segment from the arrowhead base to the endpoint to align the triangle. Allow moving and resizing in PowerPoint. Export the fill as a closed, unstroked path (`stroke="0"`, `a:close`) before the line's path in the same freeform, its colour and alpha (the colour's own, times `fill-opacity`, times the element's opacity) as `a:solidFill`; with no line, the outline is `a:ln` with `a:noFill`. Reject a nested curve as for nested lines.
  - Test: Unit tests cover precedence, associativity of `^`, unary minus, built-in functions, `erf` and `gamma` precision, recursion, unknown names, bounds, sample limits, missing-point gaps, and theme functions. Unit tests also cover `fill`, `fill-opacity`, `baseline` (default 0, outside the range, written, `bad-value`) and `stroke=none`. Rendering and PowerPoint tests cover path, arrowheads and fill. E2E checks drawing, fill, arrow orientation, canvas move and resize (units, BOM and CRLF kept, one Undo each), Undo for formula and range edits, and unknown-name diagnostics.
  - Principle: Use the same mathematical domain in every renderer and keep it independent of page placement.

- **LANG-041 (agreed)** A shape (`[shape:]`) is an element that draws the outline of a rectangle or an ellipse and puts its text in the rectangle inside it; its kind is written `type`, and a rectangle's rounded corners `radius`.

  **How to write**

  `[shape type=rect: …]` is a rectangle and `[shape type=ellipse: …]` an ellipse. Without `type` it is a rectangle. For a circle, write the same `w` and `h`. Round the corners with `radius`: `[shape radius=16px: …]`, or a share of the shorter side, `[shape radius=10%: …]` (`50%` makes the ends half circles). The text is written as in a `[box:]` and drawn in the middle of the rectangle inside the shape.

  ```koma
  [shape x=10% y=30% w=320px h=180px type=rect radius=16px:
    Measure
  ]
  [shape .tint x=55% y=30% w=240px h=240px type=ellipse:
    Compare
  ]
  ```

  **Details**

  - `[shape:]` is an element apart from `[box:]`. A box is a container for text and layout (flow, columns and rows, frames, the base of a theme's custom tags), and its rounded corners only shape its fill without changing where its text goes. A shape's outline comes first: it decides the text rectangle, the points lines connect to and the PowerPoint shape.
  - The values of `type` are `rect` and `ellipse`, the names of the SVG elements (`<rect>`, `<ellipse>`). Any other value is reported as `bad-value` (`type`) and drawn as a rectangle. The attribute has the same name as a chart's kind (`type` on a chart).
  - `radius` is a length: `px`, or `%` of the shape's shorter side (not a share of each side as CSS's `%`, so the corners never turn elliptical). `0` may leave out its unit. A value over half the shorter side (`50%`) is taken as half, as CSS rounded corners are, and nothing is reported. A number without a unit is `missing-unit`, another unit or a value that is no length `bad-unit`, and a value below 0 `bad-value` (`radius`).
  - `radius` has no effect on an ellipse: its source is kept as written and it is reported as `radius-on-ellipse` (warning), with a fix that removes it (safe: what is drawn does not change). It takes effect again if the shape becomes a rectangle, so `koma format --write` does not remove it.
  - Only `radius` decides the corners. `border-radius` written for a shape (in `style`, a theme or the document's CSS) is not used; in `style` it is reported as `shape-border-radius` (warning). The fix moves it to `radius` on a rectangle (it may change the meaning, since what is drawn changes) and removes it on an ellipse (safe). A theme cannot round every shape's corners: the shape is what its source says.
  - The text rectangle: the text goes in the rectangle that fits inside the outline's line, less its `padding`.
    - Rectangle: the rectangle inside the line, and with a `radius` of r, a further r × (1 − 1/√2) (about 0.29 r) in from each side: the rectangle that touches the corner arcs at 45°.
    - Ellipse: the rectangle inscribed in the ellipse inside the line, with the ellipse's proportions (its width and height 1/√2 of the ellipse's), centred.
  - Alignment: by default centred both ways (the theme's CSS `shape { text-align: center; align-content: safe center; }`). Change it with `text-align` and `align-content` in `style`.
  - Size: without `h`, the text rectangle is as tall as its text (a rectangle as a `[box:]`; an ellipse √2 times the text rectangle's height). Placement (free or in the flow), the width without `w`, what the body may hold (Markdown and child elements), shrinking and overflow (LANG-009) are as for `[box:]`, each taking the text rectangle as the box's content rectangle.
  - Look: by default a light tint of the theme's primary inside a 2px outline in a softer primary, both mixed into the page background, with the text in the body colour (INS-005). The style classes (`tint`, `fill`, `outline`, `bar`, `card`, `.accent` and so on) and `style` take the same declarations as `[box:]`. Themes and the document's CSS select `shape` and `shape.tint`.
  - Connected lines (INS-010): a rectangle, rounded or not, has the connection points top 0, left 1, bottom 2, right 3; an ellipse top 0, left 2, bottom 4, right 6. A line's end stops on the outline.

  - PowerPoint: Use `rect`, `roundRect` with adjustment `adj`, or `ellipse`. For rounded rectangles, the adjustment is the radius divided by the short side times 100000, capped at 50000. PowerPoint supplies the shape's corresponding text rectangle. Use only authored padding for `lIns`, `tIns`, `rIns`, and `bIns`, `anchor` for vertical alignment, and paragraph `algn` for horizontal alignment. Keep fill, line and shadow styling.
  - GUI: Move, resize and rotate with the box controls (LAY-001, INS-007). Double-click or press Enter to edit text in its text rectangle. Insertion and the Properties panel always write `type`, including default `rect`. Formatting preserves its presence or absence. Change type in source (FP-030).
  - Test: Unit tests cover type, radius, diagnostics, text rectangle calculations, and automatic height. E2E verifies text placement for rectangles, rounded rectangles and ellipses across canvas, HTML, PDF and PowerPoint, the PowerPoint geometry and adjustment, and connector points.
  - Principle: Use box-like syntax for text within an outline because HTML and CSS provide no equivalent and SVG shapes do not flow text. Use SVG names and the same `type` attribute as charts. Shape `radius` controls the actual geometry, text rectangle, and PowerPoint shape. Measure percentages against the short side as with PowerPoint's adjustment, so resizing preserves roundness. Use explicit shape types regardless of `.outline`.
- **LANG-042 (retired, migration complete)** Compatibility parsing and migration for the old `circle` tag and the `shape` attribute on boxes were removed. Use `[shape:]`. The retired syntax produces `unknown-tag` or `unknown-attribute`.
- **LANG-007 (agreed)** There are three kinds of element name: slot names, which go to fixed places of the layout; reserved words, which have no fixed place in the layout; and custom tags, which a theme declares.

  **How to write**

  Write what goes to a fixed place of the layout with a slot name (`[label: …]`, `[title: …]`, `[subtitle: …]`, `[main: …]`, `[footer: …]`). A cover also takes the cover-only slots `authors`, `affiliations` and `date`. Write an element with no fixed place in the layout with a reserved word: `box`, `callout`, `shape` or `group`.

  **Details**

  - **Slot names** (`label`, `title`, `subtitle`, `main`, and the optional `footer`) go to fixed places of the layout (LANG-010). They are named for the role of their content: `label` is a short label of the page's or the talk's context, such as the chapter or the event; `title` is what the page discusses (usually a one-line noun phrase); `subtitle` follows the title with the one sentence the page wants to say; `main` holds figures, tables and explanation. On every page, `subtitle` forms one heading with the title (LANG-017). References at the bottom of a page (`references`) are not a place to write; they are made from footnotes (LANG-024). The page number is not written but turned on with `paginate`.
  - The slot `label` has no alias and is not the layout name `section`. `layout: section` (a kind of page, the section opener) and `[label: …]` (a slot for the chapter or event name) are different things.
  - **Slots of the cover only**: `authors` (the presenters; one or more), `affiliations`, `date` (as written; never today's date). Their content is ordinary text (Markdown), with no pairing of authors and affiliations. On any other layout they are reported as `slot-not-in-layout` (warning), like other slots, and the content is kept.
  - **Reserved words**: `box` (a plain element), `callout` (a box with a marker column, LANG-028), `shape` (a shape with its text inside its outline, LANG-041), `group` (a container that only gathers elements, LANG-027). Speaker notes are written in `"""` blocks (LANG-004).
  - **Custom tags** are declared in the theme's YAML and follow HTML's valid custom element names: they start with an ASCII lower-case letter, contain a hyphen, contain no ASCII upper-case letter, space, NUL, `/` or `>`, and are not names HTML reserves. Standard tags never use a hyphen (nor will tags added later). A declaration of a name not of this form (such as `card`) or of a standard tag's name is reported as a problem of the theme (in `koma check`, a warning on the theme document), and only that declaration is unused. The theme's source stays as written. An element of that name in a document is `unknown-tag` (LANG-006), like an undeclared name: its content is drawn as an ordinary box, and its source is unchanged. While the theme has a problem, export (PDF, HTML, PowerPoint, `koma export`) reports it and stops. A tag and where it goes are separate: a custom slot takes `[box slot=left: …]`. Elements of the same tag may appear on a page any number of times.
  - **One pair of brackets is one element.** The same slot written twice on a page is not joined: the second stays a separate element, with its id, and is reported.
  - Two or more of the same slot on one page are **all drawn**: none is dropped, merged or made an error. `duplicate-slot` stays a warning and does not stop export. Without positions they are drawn on top of each other in the same frame, so the message says what happens and how to fix it: they are drawn on top of each other; give one a position, or keep one.
  - Where one title of the page is needed (the document's name, the heading read aloud, checks of the title's content), **the first in the source** is used, as with HTML's `<title>`.

  - GUI: Pasting or duplicating an unpositioned slot element offsets the copy 40 logical pixels down and right and writes `x`, `y`, and `w` without changing the original (LAY-016). Repeated pastes keep offsetting. Pasting on another page uses the slot if free, otherwise offsets the copy. Add flowing items to the flow in `main`. Each change is one undoable operation.
  - Test: Unit tests cover repeated slots, retaining both titles while using the first as the document name, and position when duplicating or pasting an unpositioned title.
  - Principle: Reserved words identify what an element is, such as `shape` (LANG-041).

## Content

- **LANG-011 (agreed)** Text inside an element is written in Markdown and LaTeX.

  **How to write**

  In running text you can use Markdown emphasis (`*…*`, `**…**`), underline (`__…__`), strike-through (`~~…~~`), highlight (`==…==`), code, links and footnotes; superscript `^{…}` and subscript `_{…}`; LaTeX math `$…$`; and attributes on a span, `[text]{.class}`. A `#` at the start of a line is a heading, `***` a horizontal rule, and lines of `$$` around a formula make displayed math.

  **Details**

  - The inline notation is Markdown's emphasis, code, links and footnotes, LaTeX math, and Pandoc-style inline attributes. Raw HTML is kept and shown as the characters written. Emphasising one word is written with Markdown's `**`; the look is the theme's.
  - Links are drawn with the theme's link colour and underline. Only links inside footnotes take the footnote text's look (LANG-024).
  - **Inline attributes**: the standard forms are `[text]{.class .another}`, `[text]{style="color: #234080"}`, and both together, `[text]{.class style="font-weight: normal"}`. The closing `]` and the attribute's `{` touch, and attributes are separated by spaces. Text and attributes are on the same line. Emphasis, highlight, code, math, links and footnotes inside the text are kept. The same brackets work on a span that holds formatting: `[**important** result]{style="color: #b42318"}` makes only “important” strong and colours the whole span; `[==important==]{style="font-weight: 700"}` adds weight to a highlight. `[text]{.underline}` is read as an existing class; a new underline is written `__text__`.
    - `style` is written as on elements: CSS declarations in double quotes. The properties allowed are `font-family`, `font-size`, `font-style`, `font-weight`, `color` and `text-decoration-line`. Values are checked and ranked as for each declaration of LANG-004. Unsupported declarations and values are not applied, are reported as `bad-value`, and keep their source.
    - Koma element tags, Markdown links and reference links, and footnotes are read first; inside code and LaTeX, inline attributes are not read. An empty text (nothing, or only spaces, between the brackets), a missing close, or an `#id` or another unsupported attribute keeps its source and is treated as text. An empty text is reported as `empty-span`: an answer blank is written with text inside, as `[answer]{.blank}` (its look set by the class) or `[\_\_\_\_]{.blank}`. Class names take the same characters as on elements.
    - The look of a class is set by the theme's and the document's CSS. `.chip` is a rounded ground with bold text (in the official themes). A class with no definition is reported as `unknown-class`, and the text shown is kept.
    - HTML and PDF draw the same way.
  - **Superscript and subscript**: superscript in text is `^{superscript}`, subscript `_{subscript}`, as in `1^{st}` and `H_{2}O`. A pair complete on one line is read; an unclosed pair, an escaped one, a pair inside code or math, and `file_name` keep their source. Strike-through `~~…~~` and LaTeX `$x^{2}$` are read as strike-through and math. Superscripts and subscripts written with older classes are shown for compatibility and are subject to explicit migration.
  - **Highlight**: `==text==`. A span complete on one line is read and drawn with HTML's `mark` (THM-018). Unclosed, escaped, and inside code or math, the marks stay as they are. `[text]{.mark}` is read as text with a class, and keeps the document's own class. Attribute delimiters with the brace in front are text of the body (LANG-032).
  - **How the notation relates to others**: shared with Pandoc are emphasis, links, code, footnotes, strike-through, highlight and `[text]{attributes}`. LaTeX follows LANG-012 and the rules for math. Superscript and subscript are Org mode's braced forms (`^{…}`, `_{…}`). A `;` at the start of a line is a Koma manuscript comment (LANG-003): kept when saving, left out of display and export.
  - **Citations reserved**: `[@key]` is reserved for a way of citing yet to come. It is shown as written and reported as `citation-unsupported`. Citations are written as footnotes, `[^label]`. Nothing is reported inside code and math.
  - **Horizontal rules**: `***`; `___` is read too. The formatter writes `***`. There are no Setext headings with `---` and `===`; the line before is never made a heading. A line of only `===` is text. A line of only `---` (indented or not) is not a horizontal rule: it is shown as written, reported as `dashes-not-rule` (warning), with one fix to `***`. A `---` in column 0 is LANG-020.
  - **Emphasis, underline and strike-through**: `*x*` is emphasis, `**x**` strong importance, `__x__` underline, `~~x~~` strike-through. In every language, including Japanese, emphasis is italic and strong importance is bold.
    - Old Koma `_…_`, `__…__` and `___…___` are read by the old rules in the command line's explicit migration and changed to `*…*`, `**…**` and `***…***`. Ordinary saving and tidying never migrate. Before applying, the text is read again to confirm the meaning is the same (CLI-004).
    - `***x***` is both strong importance and emphasis. It may hold complete inline math, code, links and footnotes. Link text is read as ordinary Koma Markdown. The same triple marks inside, and other complex nesting, are not supported: the outer marks and the inner content are kept.
    - So that a selected span can be formatted whatever the language and the neighbouring characters, `*`-family emphasis may touch characters, digits included, and punctuation without spaces. `1**word**2` makes `word` bold; `2*3*4` emphasises the middle `3`. Emphasis is never refused by guessing that digits around it make a formula. Multiplication is written as math (as `$2*3*4$`), and the literal symbol escaped (as `2\*3\*4`) or as code. Only complete delimiters are read, and the existing protection is kept: just inside spaces, escapes, code, math and link targets. Existing source is never rewritten automatically.
    - Underline reads even when the marks touch the characters on both sides. A single mark as in `file_name`, and marks in code, math and link targets, are not underline.
  - **Headings**: `#` is a heading (not a page). A heading's level is its depth in the document, not its size.
    - The heading mark is a single `#`. A `#` in plain text (directly on a page) and a `#` inside an element are both headings within the page's body, `h3` in HTML. `h1` is only the document's title and `h2` only the page's title (the `title` element). The level does not change with whether the page has a title, or with nesting (LANG-017).
    - `##` to `######` are read as headings too (so pasted Markdown is not broken). In HTML each extra mark is one level deeper from `#`'s `h3`, down to `h6`; they look the same as `#`. They are reported as `deep-heading` (note), with one fix to `#`, This fix changes the level and so may change the meaning (CLI-010): it is applied only when chosen in the GUI or with `koma check --write --unsafe`. `koma check --write`, saving and tidying never change the marks.
    - `h3` to `h6` are bold at the effective size of the text around them, with a small space below. A `#` in a figure caption takes the caption text's size. The space can be changed with the theme's `--koma-local-heading-gap`.
    - There is no notation for a large heading in plain text, and no Setext headings or HTML tags. Large text is written with classes and the document's CSS, or with inline attributes.
    - A heading in the flow of text is `#`; a heading standing on its own is a separate element or a child element. No element per heading is required.
    - The guide, examples and the GUI write headings in the source with `#` only.
    - The HTML elements are LANG-017.
  - **Line breaks and spaces**: a line break inside a paragraph is a line break. Inside a bullet or numbered list item, a non-blank line indented at least two spaces past the item's own indent (and not opening a nested list or another Markdown block) continues the same item after a hard line break (`<br>` in HTML/PDF, soft break under the same bullet in PowerPoint). Leading and trailing spaces left after the structural indentation is removed are kept even in ordinary paragraphs, and the extra spaces are shown. Inside elements there are no Markdown indented code blocks: four or more spaces still read as text. Code blocks are fences, which can name a language. When pasting Markdown with indented code, fence the code.
  - **Math**: `$…$` and `$$ … $$` (by Pandoc's rules, so `$5 and $10` is not math). For displayed math, the recommended form puts the opening `$$` and the closing `$$` each on its own line (three lines: `$$`, the formula, `$$`), and tidying writes this form (LANG-019). A one-line `$$ formula $$` is read as the same math.
  - **Comments**: a `;` at the start of a line inside an element (after the structural indentation) is a comment (LANG-003). Inside fences and raw bodies, and in the middle of a line, `;` is text.

    - GUI: KomaDocs and VS Code colour brackets, classes, attributes and values. FP-024 specifies writeback.
    - PowerPoint: Apply weight, face, size, solid colour and underline to the text run. Explain any unsupported styling.
  - GUI: Write highlights as `==text==` and horizontal rules as `***`. If nesting or adjacent delimiters prevent a meaning-preserving edit, retain source, selection and history and explain the option to split the range or edit source.
  - Test: Unit tests cover emphasis, math, line ends, comments, horizontal rules, misplaced delimiters and fixes, heading depth and size, preserving markers through diagnostics and formatting, text classes, escaping, code and math exclusions, round trips, classes and completion. E2E checks rules and comments in HTML, PDF, and PowerPoint, class application and Undo, and class styling of tables in exported formats.

  Principle: Use Markdown and CSS for inline styling and keep any additional meaning visible in source.

- **LANG-030 (agreed)** A definition list sets out terms, each paired with its explanation.

  **How to write**

  Write a term on one line, and the explanation on the next line starting with `: ` (a colon and a space or tab), the same form as Pandoc and Markdown Extra.

  **Details**

  - In HTML, `dl`, `dt` and `dd`.
  - A term may have several explanations (more `: ` lines). Continuation lines of an explanation are indented two or more spaces. Blank lines between items are optional (a term after blank lines continues the same list).
  - A `: ` line is read as a definition only when it follows a one-line paragraph (one line after a blank line or after another block). After a paragraph of two or more lines, after a list, table or heading, and with no space after the `:` (`:1`), it is text. An element tag's colon, page and document settings, and code and math are read first and are never definitions. Terms and explanations take the inline notation (emphasis, math, links, `[…]{.chip}`).
  - Look (changeable with the theme's CSS): by default the term is bold on the left and the explanation on the right, their tops aligned. The term column is as wide as the longest term, up to three tenths of the box. With the class `stack-terms` on the box, explanations are stacked, indented, under their terms. The space between items is that between list items (LYT-005), on a slide tightened in the same order when they do not fit (LYT-017). Between a term's second and later explanations, half of it.
  - Export: HTML and PDF are as on screen.
  - A line of only a colon is read as text, and a warning offers a fix that removes the line.
  - The formatter keeps the form as written.

  - PowerPoint: Use hanging indentation at the screen definition's starting position. For a side-by-side layout, put the term, a tab and the definition in one paragraph. In a stacked layout the term paragraph precedes the indented definition paragraph.
  - GUI: Enter within a definition adds a continuation line aligned to its text in both the source pane and canvas. Enter on an empty continuation leaves the definition. During IME composition, Enter commits only the conversion.
  - Test: Unit tests cover terms and definitions, multiples, blank lines, continuation, nested notation, non-definitions, positions and colon markers, and rendered `dl`, `dt`, and `dd`. E2E checks that side-by-side and stacked arrangements match between the screen and PowerPoint paragraphs.

  Principle: The authored lines mark the boundary between a term and its definition. 4 (one way): a definition list's spacing is a list's, on every kind of page (PAGE-004).

- **LANG-012 (agreed)** Everything inside a code or math fence is content: no element and no page starts there.

  **How to write**

  Fence with lines of ` ``` ` or `~~~` (four or more are fine too; a fence closes at a line of the same character, at least as many as opened it), or with lines of `$$`.

  **Details**

  - The exception is a `+++` in column 0, which is a page break even inside a fence (LANG-003).

  - Test: Unit tests cover `[box`, `]`, `---`, `#`, and shorter fences inside longer fences.
  - Principle: A fenced block has one role throughout its contents. Preserve its text while parsing the outer document.

## Settings and document CSS

- **LANG-020 (agreed)** Page settings apply to one page and are written as YAML between `---` lines in the page's preamble.

  **How to write**

  At the start of a page (after `+++`, or after the document settings on the first page), put a `---` line, write `layout` and the like in YAML, and close with another `---` line. A blank line may stand between `+++` and the settings.

  **Details**

  - `---` always opens settings; whether what follows is settings or body is never guessed from the next line. A `---` in column 0 inside settings always closes them, even inside an unclosed YAML quote, `[` or `{` (the unclosed value is `bad-yaml`, and the block is kept, LANG-021).
  - The preamble is the part after `+++` (after the document settings on the first page) and before the page's elements and text start. Tidying puts one blank line between `+++` and the settings (LANG-019). Blank lines and comments do not end the preamble. The first page needs no `+++`. Page settings are independent of the document's `===` settings.
  - A `---` in column 0 written after a page's elements or text is not settings: that one line is reported as `misplaced-settings` (error) and not shown. The lines after it are not isolated; they read as if the line were not there. Two fixes are offered, and neither is chosen automatically: `***` for a horizontal rule, `+++` for a page break. The message adds “a page break is `+++`”.
  - When the preamble's `---` does not close (`unclosed-settings`) or its YAML cannot be read (`bad-yaml`), the message also adds “a page break is `+++`”. When unreadable settings YAML has a value containing `:`, it adds that the value should be quoted. When document-wide settings (`title`, `size` and the like) are written in the first page's `---`, it adds that document settings go in `===`.
  - A page may set `layout`, `id`, `class`, `paginate`, `skip`, `logo`, `logo-alt`, `lang`, `duration` (LANG-029), and `style` for the line around the page's edge (PAGE-008). `title`, `type` and `size` belong to the document only. Unknown or unsupported settings are kept and reported.
  - Editing keeps the rest of the source, and never drops comments or unknown information. Page settings move with their page; document settings (with their `css:`) stay at the top.

  - Test: Cover unclosed settings and elements, blank lines, EOF and adjacent delimiters, protected ranges, CRLF, and stable page structure when saving, reopening or formatting.

  Principle: Give document and page settings visibly distinct delimiters that show their scopes.

- **LANG-021 (agreed)** Document and page settings are read as YAML 1.2 Core, and each setting's value is checked for its type.

  **How to write**

  `title`, `theme`, `layout` and the like are strings; `paginate` and `skip` are booleans. To write `true` or a number as a string, quote it. A YAML comment is `#`; `;` is not a comment inside YAML.

  ```koma
  ===
  title: "2024"
  theme: default
  ===

  ---
  layout: section
  paginate: false
  ---

  [title: Evening programme]
  ```

  **Details**

  - The document's and the theme's `functions` map function heads to expressions (LANG-031).
  - Strings, quoting, multi-line values, maps and lists are read as YAML means them; unknown settings keep their source and are reported. A theme's `tags` follow their schema, and custom tags are never guessed from sample elements. A theme's layout frames are defined not in YAML but by sample elements with positions and sizes (THM-011). `slots:` is not read as a setting.
  - Invalid syntax and duplicate keys leave the whole block unapplied, are reported, and keep their source. Circular references and oversized alias expansion are refused. No YAML tag is ever run as code.

  - Test: Cover value types, YAML comments and multiline values, duplicate or invalid values, CRLF, editing and reopening settings, and source preservation.
  - GUI: Editing settings changes only the selected value and preserves unfamiliar settings and comments. Protect flow-style root mappings and aliases in GUI updates and direct the user to source. Replace only the selected multiline string value.

  Principle: Follow YAML 1.2 for settings values, quoting, and comments.

- **LANG-029 (agreed)** Planned times are settings for how long to speak on a page (`duration:`) and in the whole talk (`total-duration:`).

  **How to write**

  Write `duration:` in page settings (`---`) and `total-duration:` in document settings (`===`). Both take minutes and seconds as `m:ss` (`1:03`, `20:00`; up to three digits of minutes, and two digits of seconds up to 59). In YAML 1.2, `1:03` is a string, so no quotes are needed.

  ```koma
  ===
  title: Talk
  total-duration: 20:00
  ===

  ---
  duration: 1:03
  ---

  [title: Why echoes fade]
  ```

  **Details**

  - `duration` may be written only on pages, `total-duration` only on the document. Written in the other block, it is reported as `setting-out-of-scope` (LANG-020).
  - A value of another form (`2m`, `1:75`, an unquoted number such as `90`) is reported as `bad-value` (warning), with how to write it (as `duration: 1:30`). The page (for `total-duration`, the document) is treated as having no plan, and the source stays as written.
  - Without `total-duration`, the plan for the whole talk is the sum of the `duration` of the pages that have one. A page with `skip: true` (SLD-008) is not presented, so its `duration` is left out of the sum and out of the presenter view's counting. Pages without a plan are left out of the sum.
  - The key for a page's plan is `duration:`. A page's `time:` is not read as a plan: like any unknown key it is reported as `unknown-setting` (warning) and is not a plan. No fix or rewrite by tidying is offered, and the GUI does not rewrite it. A document's `time:` is `unknown-setting` too.
  - Notes (LANG-004) are text for people, not read as times. When a page has no `duration` and the first line of its notes (not counting blank lines and `;` lines) has the form of `m:ss` joined by `+` and ending in `= m:ss` (`0:59 + 0:04 = 1:03`), or is a bare `m:ss`, it is reported as `notes-time` (note), with one fix that moves that line to `duration:` in the page settings. The value moved is the one right of `=` (read as this page's time), or else the sum. If the page has no settings block, one is made; notes left with nothing else are removed with it. Nothing is rewritten automatically (choose the fix in the GUI, run `koma check --write --unsafe`, or fix it by hand; the fix may change the meaning, CLI-010).
  - How the presenter view shows it is PRS-008. HTML and PDF do not show it.

  - PowerPoint: Keep planned time out of PowerPoint because converting it into auto-advance or rehearsal timing would change presentation behaviour.
  - Test: Unit tests cover `m:ss`, document and page scope, invalid values and missing times, ignoring notes, migration fixes with CRLF and comments, when fixes are unavailable, and page `time:` producing `unknown-setting` without a planned time or fix.

  Principle: Use `duration` for both page and document planning times.

### Document CSS

<!-- spec:deck-css -->
A document's CSS is written in `css:` in the document settings (`===`). The value is read by its YAML shape, never guessed from its content.

```koma
===
title: Talk
css:
  - styles/talk.css
  - |
    title { color: #294d73; }
    page.dark { background: #17212d; color: white; }
===
```

- A literal block (`css: |`, `|-`, `|+`) is CSS written in the document.
- A one-line string ending in `.css` (in any case) is the path of a CSS file inside the document's folder. It may be quoted. It is relative, separated by `/`, with any leading `./` dropped. A URL, anything starting with `/`, and anything with `\`, an empty part or `..` is not a path.
- A sequence lists those two kinds, applied in the order written, joined as one CSS.
- Any other value (a folded `>`, a one-line string not ending in `.css`, a number, a map, an empty sequence, a sequence with a non-path string) is reported as `bad-value`, and none of it is applied.

CSS files are read under the same rules as images: only inside the document's folder, checked by their real path, never leaving the folder through `..` or links, UTF-8 and 256 KiB at most. A file that cannot be read is reported as `css-file-unavailable` (error), and only that file is left out. `url()` inside a file is relative to the document's folder. CSS from a URL is never read. `@import` is not read, in written CSS or in files, and is reported. Scoping, `page.class` and the checks are the same for written CSS and files.

Page settings have no `css:` (`setting-out-of-scope`); there is no per-page CSS. A page's look comes from the `class` in its page settings, put on the page's outer frame and selected by `page.class` in the document's CSS. No other selector of pages is added, except that a page's edge lines may be written as declarations in that page's `style:` (PAGE-008). Line declarations on `page { … }` (`border` and the per-side `border-*`) apply to a line layer inside the page, not to its outer frame, and move nothing on the page.

`:::` followed by attributes opens a memo (LANG-048); otherwise it is a reserved mark with no use. A bare `:::` line in column 0, in the document's preamble or on a page, isolates its source up to the matching `:::` (or the next `+++` in column 0) and is reported as `misplaced-scoped-block`, pointing to the document's `css:`. A `::: name` line at the root is reserved for future declarations, reported as `unsupported-declaration`, and isolated the same way. An indented `:::` inside an element is Markdown text.

Tag, ID, class, compound and list selectors and `*` match only the document's Koma elements. The page itself is selected with `page { … }` and `page.class { … }`, written like an element. `page` is the name of a virtual parent, reserved as a tag name and never written in the source (a written `[page …]` is `unknown-tag`). `page` takes one class at most; an ID, two or more classes, combinators or pseudo-classes are reported and the block is not applied. The automatic page number is selected with the reserved name `page-number`, as `page-number { … }` (also inside `@layout name { … }`); it takes neither ID nor class, and if given one, the block is reported and not applied. `page-number` is reserved as a tag name and cannot be a custom tag. The page's three bands are selected the same way with the reserved names `page-header`, `page-body` and `page-footer` (THM-023): each alone in its rule, with neither ID nor class, also inside `@layout name { … }`; they hold no Markdown parts and cannot be custom tags. A grid written on `page` itself is reported as `legacy-page-grid` and not applied. `@slide { … }` and `@page-number { … }` are reported and not applied, like any unknown at-rule. Looks for one layout go inside `@layout name { … }` (LANG-026). Unsupported combinators, attributes and pseudo-classes are reported, and no block is partly applied. No outside resource or executable code is loaded.
<!-- /spec:deck-css -->

- **LANG-026 (agreed)** `@layout name { … }` makes rules in the document's and the theme's CSS apply only to pages of one layout.

  **How to write**

  Write the layout's name after `@layout` (LANG-010, including a theme's named layouts), and ordinary rules inside `{ … }`. For example: `@layout cover { subtitle { font-size: 46px; font-weight: 400; } }`. `@layout cover { page { … } }` applies to the pages of that layout themselves. `padding` written on `page` decides the area of the flow directly on the page (LANG-008).

  **Details**

  - It works the same way for every tag (`title`, `subtitle`, `label`, custom tags, classes, IDs). No tag has an exception of its own.
  - Only rules may go inside. There is one name, unquoted. Declarations written directly inside, nested `@` rules, and a missing name or more than one are reported, and the block is not applied.
  - When a rule for all pages and a rule of the layout both match the same element, the layout's rule wins whatever the order written (it weighs one class more).
  - The official themes use this to give the cover's subtitle the look of LYT-016 (lead size, not bold, body colour).

  - Test: Unit tests cover restricting by layout, applying to all tags, specificity, and invalid selectors. E2E covers the default cover subtitle's 36 px and 400 weight (LYT-016).
  - Principle: Use HTML names and CSS combinators for selecting components inside an element (LANG-038).

- **LANG-038 (agreed)** The document's and the theme's CSS can select the parts Markdown makes inside Koma elements (paragraphs, list items, headings, pictures, table headers and cells) by their HTML names.

  **How to write**

  Write the part's name after a selector of Koma elements and a space (`box.tint p { … }`, `callout li { … }`). A part's name alone selects it inside any element (`h3 { margin-block-end: 0.3em; }`). `+` between two parts selects the one right after (`p + p { margin-block-start: 0.6em; }`).

  **Details**

  - Parts: `p`, `li`, `h3`, `img`, `th`, `td`. `caption`, `figcaption` and `table` are selected as before. The list names `ul`, `ol`, and `dl` apply only on either side of `+`, alone or in a part-only `:is()`. A bare `ul`, a bare `:is(ul)`, or an element followed by `:is(ul, li)` does not select list containers. Generated `page` and `page-number` have no Markdown parts. Report these forms as `part-selector-unmatched` and omit that rule alone.
  - Forms: `[selector of Koma elements] part`, or `part + part` (each a name, or `:is()` listing part names only). A part takes no ID, class, pseudo-class or attribute. `>`, `~`, a part after a part, and a Koma element after a part are not applied.
  - The part names are reserved and never name a tag.
  - Only what an element's own text writes in Markdown is selected: not the footnotes Koma draws, nor a frame's own text (`label`, `title` and so on), which its tag selects.
  - In specificity a part counts as one type selector. The document's CSS is outside the theme layer and always wins over the theme.
  - Other HTML names inside elements (`strong`, `a`, `blockquote` …) are not selected; text is styled by text classes (LANG-011).
  - A Markdown name written in a form that selects nothing (`ul { … }`, `box > li { … }`, `strong { … }`) leaves out that rule alone and is reported as `part-selector-unmatched`, naming the forms that work. Report at the document CSS selector, or at the `css:` setting when it references the stylesheet. Other rules apply. Editing, presentation, HTML, PDF and images share rendering. PowerPoint copies the result’s sizes, colours and spacing.

  - Test: Unit tests cover selectors, diagnostics, reserved names, weights, and exclusion of frame text. E2E checks colour from `box p` and spacing from `p + p` across canvas, HTML, PDF and PowerPoint.
  - Principle: Target Markdown's HTML elements such as `p` and `li` with CSS names and combinators. Restrict selectors to the Koma element. Omit `>` so the author need not account for Markdown's nesting depth. Report a name that does not work in the accepted selector forms.

<!-- spec:keyframes -->
`@keyframes` in a verified theme and in document CSS are applied to the editor, presenting and HTML with their names kept apart per page. Only document CSS is separated per page; the order of theme then document, specificity, `!important` and ordinary `var()` are kept. CSS that cannot be separated is not partly applied, and the reason is given. PDF, PNG and PowerPoint are still output in the base style without animation, and say so. Stilling other media such as video is not promised.
<!-- /spec:keyframes -->

## Conformance

<!-- spec:conformance -->
Conformance promises syntax and meaning. Rendering is described in prose, and pixel-equal output is not promised.

- Syntax: the same source produces the same Koma AST with the same positions. The promised shape is the node kinds (`type`) and fields in KAST-001's table, the kinds of `sourceLine` (`type`), and the positions (`position`) of KAST-002. `data` (the Internal column of KAST-001's table; `data.openFence`, `data.line` and `data.close` are the scanner's records) and the internals of the implementation that builds the tree are not promised.
- When the tree's shape is promised: a version promises the tree's shape and positions only when all three hold: the kinds of `sourceLine` are listed in KAST-001, a test compares the spec's tables with the types in `packages/koma/src/core/lang/ast/tree.ts`, and `data` and the other internals are marked as outside the promise. A version where they do not all hold promises only meaning and diagnostics, and the tree's shape moves to the next version. All three hold now. That depends on the unit test that compares the tables with the types and with trees read from the bundled examples (KAST-001) staying green.
- Diagnostics: the same source produces diagnostics with the same codes, severities and ranges (see the list of diagnostics in Semantics).
- Meaning: the same source produces the same placement and sizes (LANG-008, LANG-009, LANG-023).
- The conformance suite: a set of `.koma` inputs, each with its expected syntax tree, diagnostics and placement in numbers, cut from the unit tests that name a spec ID and use no DOM, and filed by rule ID.
- Rendering: how HTML, PDF and PowerPoint look (LANG-017 and the official themes' looks) is informative prose, outside the conformance suite.
- Writers: tools that tidy or edit also keep the standard form (LANG-019) and the source they did not change (FMT-014, FMT-015, LANG-014).
- Versions: how the language's version changes follows the compatibility policy below.
<!-- /spec:conformance -->

## Page transitions and entrance effects

- **LANG-044 (agreed)** A page's `transition` determines how it comes into view. Use `none`, `fade`, or `push` in the document or page settings. A page setting overrides the document setting. The default is `none`.

  A forward turn to an adjacent page takes the arriving page's effect. Going back reverses the same boundary. A push enters from the right when going forward and from the left when going back. Non-adjacent turns, direct number entry, Home, End, and starting a presentation show the page immediately. Skipped pages are left out of the sequence. An invalid value is reported as `bad-value` and uses the inherited value. Articles and posters retain the setting with a `type-unused-feature` note.

  - App: Select the effect in the Animation tab of the Properties panel (FP-031).
  - PowerPoint: EXP-009。
  - Test: Unit tests cover scope and precedence, skipped pages, `bad-value`, `type-unused-feature`, and formatting preserving the value. E2E is covered by PRS-010.
  - Principle: HTML and CSS have no boundary for successive presentation pages, so use the page settings. Use familiar presentation terminology and one document-to-page order of precedence.

- **LANG-045 (agreed)** An entrance effect (`step-effect`) decides how an element first becomes visible on its step. Write it in the document or page settings, or use it as an element attribute. The accepted values are `appear`, `fade`, and `rise`. The element's value wins, followed by the nearest ancestor that provides a value (a `[group:]` it is in counts as one, LANG-027), then the page, then the document. The default is `appear`. A rise reveals the element from its bottom edge without moving it.

  Only the outermost element that becomes visible on a step animates. Children that share their parent's step appear with that parent. A child with a later step enters with its own effective effect. Going backward hides a step immediately. Ungrouping a `[group:]` carries its `step-effect` onto direct children that do not write their own (LANG-027). `step-effect-unused` identifies an effect written where the element enters together with a parent or where neither the element nor its descendants have a step. Invalid values are reported as `bad-value` and fall back to the inherited effect. Quoting a value keeps its meaning. The formatter places the attribute after `step`. Articles and posters retain it with a `type-unused-feature` note.

  `step-items` shows what an element holds one item at a time, keeping its layout, its frame and its spacing (LYT-017): an item not yet shown keeps its place, unseen.
  - Its items are each item of a list written at its top level and each other block or element at its top level. A heading, drawn at levels 2 to 6 inside an element (LANG-017), comes with the item after it, and one with nothing after it is an item of its own.
  - `step-items=all` shows every item one step after the last, from the element's `step`, or from 1. `step-items=rest` shows the first item with the element and the rest from its `step`, or from 1. With `all` or `rest`, the element's own `step` is where its items start, and the element itself shows with what holds it.
  - `step-items=(0, 1, 2)` gives each item its step in written order, `0` being shown with the element. The element keeps its own `step`, and an item never comes before it. An item past the end of the list is shown with the element.
  - Items enter with the element's effective effect. A value other than `all`, `rest` or a list of whole numbers from 0 is reported as `bad-value` and ignored. The formatter places the attribute after `step-effect`. Articles and posters retain it with a `type-unused-feature` note.

  ```koma
  [main step-items=(0, 1, 2):
    - Shown from the start
    - Shown on step 1
    - Shown on step 2
  ]
  ```

  - App: FP-031。PowerPoint：EXP-009。
  - Test: Unit tests cover five precedence stages, ancestor values, animating only the outermost nested step, both reasons for `step-effect-unused`, invalid values, and formatting order. Unit tests cover each form of `step-items`, heading items, invalid values, the formatter's order and articles. E2E is covered by PRS-010; EXP-009 checks the paragraph ranges PowerPoint is given.
  - Principle: Koma's `step` already holds the order and count. Known effect names support PowerPoint export. Use one order of precedence from document to page to element, with the nearest value winning.
