# FMT: File format

A deck is one Markdown file. Its Markdown layer extends CommonMark and GFM with math and generic directives such as `:::name{attrs}`.

## General

- **FMT-001 (agreed)** A `.koma` file is UTF-8 text. Line ends are read as LF, and the line ends that were read are kept when saving.

  **How to write**

  Save as UTF-8. Line ends may be LF, CRLF or CR (LANG-003).

  **Details**

  - A file with mixed line ends is saved with the most common one (LF on a tie).
  - A UTF-8 file that began with a byte order mark keeps it when saved.
## Flow areas and boxes

- **FMT-008 (agreed)** The coordinate system is logical px with its origin at the page's top left; the default slide page is 1920×1080 (PAGE-001).

  **How to write**

  Lengths written in `px` (`x=96px`, `w=480px`) and a line's ends `x1`, `y1`, `x2`, `y2` are logical px of this system (positions are measured from the parent, LANG-004). When the page size changes, it becomes the logical px of that size (PAGE-001, PAGE-002).
- **FMT-009 (agreed)** The order of attributes in an element's tag has no meaning: any order reads the same, and only explicit tidying puts them in a set order.

  **How to write**

  Write attributes in any order. When an attribute is written twice, the first takes effect (LANG-004). Tidying orders them as name, `#id`, classes, `x` `y` `w` `h` `rotate` `z`, other known attributes, and unknown attributes. For example, tidying turns `[box .note style="color: red" w=40% x=10.5% data-n=1:` into `[box .note x=10.5% w=40% style="color: red" data-n=1:`.

  **Details**

  - Explicit tidying (`koma format`, `koma check --write`, the app's Tidy) separates the tag's words with spaces in this order:
    1. The element's name; 2. `#id`; 3. each `.class` (keeping their order among themselves). `id=` and `class=` come after them.
    4. `x` `y` `w` `h` `rotate` `z`
    5. Other known attributes in this order: what to draw (`slot` `src` `alt` `crop` `lang` `widths` `f` `range` `baseline` `fill` `fill-opacity` `stroke` `points`), a line's ends and connections (`x1` `y1` `x2` `y2` `from` `from-side` `from-at` `to` `to-side` `to-at` `route` `arrow` `label-at` `label-side`), and the rest (`weight` `marker` `dir` `step` `step-effect` `style`)
    6. Unknown attributes (including looks written as attributes, like `opacity=`) last, in the order written
  - Values move as written: no rounding, no change of unit, no change of quoting (quotes are removed only where tidying could always remove them, LANG-004).
  - A tag with a duplicated attribute (`#id` and `id=`, `.class` and `class=` count as the same attribute), with a bare word (`bare-word`), or with `name=` or `role=`, keeps the order of each word. A tag held as `joined-tag` (LANG-004) is left as written.
  - Rewrites other than explicit tidying (moving or resizing on the canvas, the format panel, MCP `setAttributes`) keep the written order. Attributes whose value changes are rewritten in place; attributes whose value does not change are not rewritten. A new attribute goes into its place in the order above without moving written ones: before the first written attribute that comes later in that order, or else at the end of the tag (even when the written order differs from the order above). Several attributes added at once follow the order above. So a tidied tag stays tidy after the GUI rewrites it.
  - The command line and the app use the same tidying function.

  - Test: Unit tests cover where GUI edits insert attributes, differently ordered tags, and added and removed attributes. A property test verifies that formatting an edited, canonical tag makes no further changes.
  - Test: Unit tests cover list order, unknown and duplicate attributes, and fractional or unit-bearing values. Property tests check idempotence and equality of the parsed tree and diagnostics before and after formatting, apart from attribute order.
## Math

- **FMT-011 (agreed)** Math in text is written `$...$`, and displayed math `$$ ... $$`.

  **How to write**

  Math in text is `$x^2$`; displayed math is enclosed in `$$`. The delimiters of displayed math may stand on their own lines or on the formula's line (the recommended form is in LANG-011).
- **FMT-012 (agreed)** `\$` is not a math delimiter but a literal `$`.

  **How to write**

  To write `$` as a character, as in prices, write `\$` (`\$5`).
- **FMT-027 (agreed)** Explicit completion assists LaTeX command entry within recognised inline and display math in the document source, page source, and box body, and in raw math elements. A small set of options can complete fragments such as `\in` to `\int`. Suggestions use commands supported by the shared math renderer (RND-003). Accepting one replaces only the chosen fragment. Structural editing, limit fields, argument templates, and automatic migration have separate contracts.
  - Share math ranges with the parser. A single unclosed `$` stays ordinary source. Offer no completion in ordinary text, code, diagrams, YAML, CSS, or after an escaped character. Preserve unsupported LaTeX, delimiters, and surrounding source.
  - Suppress presentation and acceptance during IME composition. After waiting, recheck the document, page, target, selection, and source revision. An edit followed by Undo to the same text must not revive an old suggestion. Explicit acceptance is one Undo or Redo step. Dismissing leaves source and history intact. With no suggestion, preserve existing Enter, Tab, Escape, and tag completion behavior.

## Saving

- **FMT-014 (agreed)** A file read and saved without changes is byte for byte the same as the original.

  **How to write**

  Nothing is needed from the writer: the source, with its line ends, byte order mark, spaces and comments, stays as it is.
- **FMT-015 (agreed)** Koma rewrites only the range of characters a change is about.

  **How to write**

  Nothing is needed from the writer. The formatting of everything else (blank lines, indentation, how attributes are written) is unchanged.


## Inline HTML, footnotes, and figures

- **FMT-020 (agreed)** Footnotes are written as in GFM (GitHub Flavored Markdown).

  **How to write**

  Write `[^label]` in the text, and `[^label]: text` at the start of a line; continuation lines are indented. A label is a string without spaces. How they are drawn is LYT-012.

  - Test: Unit tests.
## Presentation steps and retired formats

- **FMT-016 (agreed)** Steps reveal elements one stage at a time while presenting.

  **How to write**

  Write the order to show in the common attribute `step`: `[box step=1: text]`, `[col step=2: text]`, `[row step=2: text]`. An element without `step` is shown from the start. The form `{step=1}` is not in the grammar.

  **Details**

  - The value is a safe integer of 1 or more. Presenting reveals the valid steps from the smallest, those with the same number together, and goes to the next page once all are shown. A nested element's step is the largest of its own and its ancestors'; a child without one inherits its parent's. The written value is never rewritten. No empty steps are made for numbers no element uses.
  - Going back hides the last step shown. Going to the previous page shows its last step; Home is the first page's start, End the last page fully shown. Restarting the presentation shows the chosen page's start. A hidden element still takes its space.
  - Editing, static HTML, PDF and PowerPoint show everything. No timelines or animations are added.

  - GUI: The Properties panel handles steps of selectable top-level boxes. Set steps for inner columns and rows in source.
  - Test: Unit tests cover parsing, rendering, and minimal attribute edits. E2E verifies presentation and presenter synchronisation, saving, reopening, Undo and Redo, and static output.
