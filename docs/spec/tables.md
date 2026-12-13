# TBL: Tables

Use GFM tables in body text. A standalone `[table src="assets/results.csv": Results]` references CSV or TSV and uses the first body paragraph as a caption and later paragraphs as notes. Edit source-file cells in the referenced file. A `[table:]` without `src` can wrap one Markdown table with widths, an optional preceding caption paragraph and following notes (TBL-007). Refuse invalid mixtures of source and inline tables or unsupported block structures, preserving source. See [Table editing](../adr/table-editing.md) for shared one-column recognition and verification of pasted cell ranges and history.

- **TBL-001 (agreed)** Render alignments from `:--` (left), `:-:` (center) and `--:` (right). Numeric columns can align right.
  - Test: Verify alignment in rendered HTML.
- **TBL-002 (agreed)** The default theme uses stronger rules at the top and bottom, a fine rule under the header, no vertical rules, and slight spacing between rows. This keeps numeric tables legible without a heavy grid.
  - Change rules, header backgrounds and striping via document or theme `table`, `th` and `td` declarations such as `border-*` and `background` (THM-022, LANG-038). `--koma-table-*` holds internal rendering values.
  - Use one column grid for headers and body inside the parent width. Start with equal shares. Give each column at least the width of its longest unbreakable run, borrowing equally from columns with space without narrowing them below their own minimum. If the minima do not fit, return to equal widths. Wrap at ordinary word boundaries. Break a word only in the fallback or when the word itself cannot fit. Keep numeric runs such as `98.61–98.96` and `2024-11` together for measuring and wrapping, except in the equal-width fallback. Preserve source, copied characters and output text.
  - Use the same measured widths on canvas, in thumbnails, presentation, HTML, PDF and PowerPoint.
  - A width on theme header cells overrides automatic allocation. Use `box-sizing: border-box` for percentages including padding. An explicit `widths=` overrides both (TBL-007).
  - Test: Check rules and theme styling, width allocation and long identifiers, and consistent HTML and PowerPoint widths.
- **TBL-003 (agreed)** Paste a spreadsheet range from Excel, Numbers or Google Sheets into Source or canvas as a Markdown table when the clipboard has tabular text or an HTML table. Use the first row as headers, align numeric-only columns right, and escape pipes in cells.
  - Treat a single row or column as ordinary text.
  - Acceptance: Pasting two rows by three tab-separated columns yields a three-column table with headers.
  - Test: Check conversion and E2E with a fixture clipboard.
- **TBL-004 (agreed)** Insert Table, a single-file drop on the canvas, and the Source `/table` action select a CSV or TSV for a standalone reference table. Refer to verified files inside the document folder by relative path. Otherwise save a copy to document assets (AST-003, AST-004). Source-pane file drop is outside this flow.
  - Parse tabs for `.tsv` and commas for `.csv`. Use the first row as headers and support UTF-8, quotes, quoted newlines and empty cells. Fill missing cells and warn about uneven columns. Limit to 16 MiB, 10,000 rows, 200 columns and 100,000 padded cells. Properties edits reference and caption and can reload. Display, presentation, HTML, PDF and PPTX use the same data. Missing or invalid references withhold incomplete output.
  - `koma check --layout` reads references and reports missing files, invalid content and uneven columns. Source-only `koma check` does not read external tables.
  - Test: Unit and fixture coverage checks selection, save and reopen, export and preservation of data.
- **TBL-005 (agreed)** Export an editable native PowerPoint table with cell text, alignment, bold headers and TBL-002 rules.
  - Test: Check PPTX rows and columns and verify manually in PowerPoint and Keynote.
- **TBL-006 (agreed)** Edit Markdown cells directly on the canvas. Keep referenced CSV cells read-only and leave their data editable in the source file; pressing to write one says so and points to Reload Data. Hide pipes and separator marks in the editing UI.
  - In an explicitly placed box, first click selects the box and double-click edits a cell. After extracting footnotes, an empty generated body wrapper with no source does not receive clicks or an empty hint. Preserve authored main slots, empty boxes, nonempty body and footnote interactions. Opening or closing alone writes no text or geometry. Cell changes remain undoable.
  - In body text, one click opens the clicked cell and retains other rendered cells (LYT-005). Cells accept inline Markdown, including emphasis and math.
  - Tab and Shift+Tab move forward and back. Enter moves down, adding a row at the end. Shift+Enter writes an in-cell `<br>`. Esc or a click outside closes the editor.
  - Escape a typed pipe as `\|` in source.
  - Follow GFM 4.10 in the readers, highlighter and editor via `packages/koma/src/core/lang/semantics/tables/table-row.ts`. Unescaped pipes delimit cells even inside inline code. Outer pipes are optional. A table starts when a pipe-separated header is followed by the same number of separator cells. Body rows continue to an empty line or another block, even when a body row has no pipe. A pipe row without a separator is prose. Display escaped pipes as literal pipes, including in code. Inside TeX, `\|` retains its math meaning.
  - Add or remove rows and columns from the context menu opened by right-click, touch long press, menu key or Shift+F10. A keyboard command while editing targets that cell. When its table is selected without a cell editor, target the last cell. The menu offers adjacent insertion, deletion of the current row or column, and left, center or right column alignment. While editing a cell, Properties offers the same actions (FP-006).
  - With one table element selected, Properties offers row and column counters with minus and plus. Add at the end or remove the last one, preserving the header, only body row and only column. A short instruction points to the menu for adjacent insertion and removal. The canvas has no persistent plus overlay.
  - Preserve ordinary Markdown. Rewrite only the affected table, and only the cell text for a cell edit.
  - Test: Unit coverage checks cell ranges, row and column edits, alignment and escaped pipes. E2E checks click, Tab, Enter, right-click, long press and Shift+F10.
- **TBL-007 (agreed)** Support explicit column proportions, captions, notes and in-cell line breaks.
  - Supply one positive number per column, as in `[table src="assets/r.csv" widths=(1, 3, 2): Results]` (LANG-037). Headers and body share these proportions, which override automatic and theme widths in all views and exports. To give a Markdown table widths, wrap it in `[table widths=(1, 3):` and a closing bracket. Its cells remain editable (TBL-006).
  - In a wrap without `src`, the single optional paragraph before the table is its caption. Any following paragraphs are table notes, with a blank line after the table. Report two or more leading paragraphs, multiple tables or nonparagraph content around the table while preserving source. Without the blank line, GFM may read following text as a table row.
  - For `src` the first body paragraph is the caption and the rest are notes. Notes require a caption, since removing only the caption would reinterpret the first note.
  - Render the caption above with `<caption>` and the figure-caption gap (THM-001). Notes are left aligned below at 0.75 times that gap and 0.8 times body text size. Use the caption color (`--koma-caption-color`) and the note paragraph spacing based on its own font size, 0.5em by default. Export captions and notes around the table in HTML, PDF and PowerPoint, outside native PowerPoint cells.
  - Properties offers the caption checkbox, a one-line caption field and notes with one note per line for both referenced and wrapped tables. Write or remove the matching source in one Undo step. Format one blank line between caption and table and between table and notes. Canvas editing follows AST-012.
  - Report empty, invalid or nonpositive widths and wrong arity as `bad-value` for `widths`. Source check can validate Markdown table columns. Report referenced CSV column mismatches in `koma check --layout` and in the UI. Use TBL-002 as fallback.
  - When editing a Markdown cell, Make Column Narrower or Wider (FP-006) moves five percent of table width between the current column and the one to its right, or its left if last. Keep each column at least five percent. Write integer weights summing to 100 and wrap a bare table if necessary in the same Undo step.
  - Display `<br>` in Markdown cells and quoted CSV newlines as line breaks. Write both as `<a:br/>` inside a PowerPoint paragraph. Pass measured, proportional widths to PowerPoint.
  - Wrapped and bare tables use the same text size inherited from their element or body. A theme or document CSS `table` selector applies once. A wrapper's inline `font-size` overrides for its table. Use a table or parent style for explicit sizing.
  - Test: Check widths, invalid wraps and arity, narrower and wider, CSV newlines, table selectors, caption and note formatting and editing. E2E checks matching geometry and type size, source and Properties edits, and caption, notes, widths and breaks in HTML and PowerPoint.
- **TBL-008 (agreed)** Combine named table classes as with box styles (THM-008). The theme defines their appearance.

  | Control | Class | Appearance |
  | --- | --- | --- |
  | Rules: Horizontal / Grid | `grid` | Vertical and horizontal 1 px rules in `--koma-line`, retaining the header rule. Without Grid use the horizontal TBL-002 rules. |
  | Striped | `striped` | Give alternate body rows, starting with row 2, a light neutral background. |
  | Accent Header | `accent` | Use a 6 px accent top rule and an accent bottom rule at its existing 3 px width. Center bold accent header text on a light accent background. |
  | First Column as Headers | `row-heads` | Use bold row headers in the first body column, with `<th scope="row">` for assistive reading. |

  - Defaults mix line color 35% into the page for stripes and primary color 10% into the header background. Keep fills opaque. Use `table`, `th` and `td` declarations to customize (THM-022).
  - Both reference tables and Markdown wrappers accept these classes without changing content, cell positions or editors. Preserve other classes, CSS and attributes. The old layout grid syntax has no effect on this table class.
  - HTML, PDF and PowerPoint preserve the same appearance. Map borders and fills to native cells in PowerPoint, choosing the thicker border when neighbors disagree, and preserve header alignment, color and bold row-header text.
  - Offer Rules, Accent + Striped, Striped, Accent Header and First Column as Headers in Properties during cell editing or when a table element is selected. Accent + Striped applies or removes both in one edit, and is active when both are present. A bare Markdown table is wrapped during the same edit. Keep the active cell open. Each action is one Undo step.
  - Test: Check class reading, row-header semantics, theme styles, PPTX cell rules and fills, wrapper edits, class combinations and edit guards. E2E verifies toggling, wrapping, Undo, selection and theme styling.
- **TBL-009 (agreed)** Source `.accent` and the label Accent Header remain stable. Use the `--koma-primary` role for the color (THM-030).
  - Test: Verify the primary-based defaults and that `.accent` produces no unknown-class finding.
- **TBL-010 (agreed)** A `[table]` with a written height fills it: its caption, notes and header row keep their own height, and its body rows share the rest evenly, each at least its own height, with their cells' text centred vertically. Without `h=` a table keeps its natural height.
  - Two tables written with the same `y=`, `h=` and text size have their top rule, header rule and bottom rule at the same heights, whatever their row counts.
  - When the rows need more than the height, fitting follows LYT-017 first: no row is made shorter than its text, and no text is made smaller to fill a table.
  - Canvas, thumbnails, presentation, HTML, PDF and PowerPoint draw the same row heights. PowerPoint writes each row's height and centres the cells' text (`anchor="ctr"`). A theme or document `td` rule's `vertical-align` overrides the centring.
  - Test: Unit tests check the shared row heights with and without `h=`, with a caption and notes, and the PowerPoint row heights and centring. E2E checks that two tables with different row counts align their top, header and bottom rules within 1 px, and that a table without `h=` keeps its natural height.
  - Principle: 5 (one sentence). CSS leaves how a table's extra height is shared to each browser, so Koma states one rule that every view and export draws alike.
