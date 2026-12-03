# Label alignment, repeated cards and page content replacement

Support fixed-size labels, repeated cards, and swapping page layout or content when rebuilding slides from other tools in Koma.

## Vertical alignment in fixed-size labels

- **RND-016 (agreed)** Center vertically aligned text in fixed-height frames using the midpoint of its glyph metrics. Small labels such as rounded tags should look centered in both Japanese and Latin text.
  - Apply glyph alignment to elements that meet all three conditions. They have a fixed height from an explicit `h`, a theme slot rectangle or a height-sharing area. They have `align-content: center` from the theme or their `style`. They contain only paragraphs, without lists, figures, tables or child elements. Top and bottom alignment and content-sized elements retain their existing placement.
  - Use the first line's top and the last line's bottom to find the text midpoint. Place it at the center of the content rectangle inside `padding`. Preserve the line spacing.
    - For a line containing Latin letters or digits, use cap height above the baseline and the baseline below. Apply the same rule to lowercase-only text to keep typing stable.
    - For a line consisting of Japanese ideographs, kana and full-width punctuation, use the top and bottom of the ideographic em box.
    - Mixed lines follow the Latin cap-height and baseline rule.
  - Read `sCapHeight` from the font's OS/2 table and ideographic metrics from BASE. When unavailable, use 0.7 em cap height and an ideographic box from 0.88 em above to 0.12 em below the baseline. Use font metrics so the position remains stable across glyphs.
  - The canvas, HTML, PDF and images share rendering and alignment. CSS `text-box` with `trim-both cap alphabetic` and metric-derived offsets must reach the same position. PowerPoint uses vertical centering (`anchor="ctr"`) and the difference between `tIns` and `bIns` to align to the rendered midpoint. On a 1920 px wide page, all outputs put the midpoint within 1 px of the frame's center.
  - Existing source syntax and text stay unchanged.
  - Test: Unit tests cover script detection, font metrics and fallbacks, and PowerPoint inset calculations. E2E scans the pixels for `TAG 01`, `tag`, `準備`, and `準備 Q3` in rounded 220 × 60 px labels. The midpoint of the applicable metrics is within 1 px of center. Check the same placement on canvas and with `koma export --to png`, and verify that PowerPoint exports the insets.

## Duplicating repeated cards

- **LAY-029 (agreed)** For an element without `x` and `y`, Cmd/Ctrl+D or Duplicate writes the same source immediately after the element under the same parent and at the same depth. This applies inside columns, rows, body, boxes and direct page flow. Explicitly positioned elements follow LAY-016.
  - Copy the tag's classes and `style`, including `padding`, `border-*`, `align-content`, and `text-align`. Retain child elements, text, and source lines outside notes. Preserve omitted `x`, `y`, and `w`. Choose the next numbered ID (LANG-004), and indent copies using the [source pane rules](source.md#koma-language-editing).
  - Placement follows the enclosing structure.
    - A card in a stack of `[box:]` elements under `[col:]` is copied immediately below itself in the same column.
    - If the card is the only content of a subdivision, such as one `[col:]` under `[row:]`, copy the whole subdivision with its `weight`, classes and `style` immediately after the original. The split gains one area.
  - Select the copy at the same depth. For a whole subdivision, select the card inside it. Esc still moves one level outward (LAY-025).
  - One Undo restores the exact source and selects the original. One Redo returns the copy. Multiple selections are copied after their respective originals in one Undo step.
  - Offer Cut, Copy, Duplicate and Delete in the context menu for elements selected by drilling into a group (LAY-025, LAY-017).
  - Test: Unit coverage checks both locations, preservation of `style`, classes and children, numbered IDs, CRLF and indentation. E2E duplicates a nested card in a two-column, three-row arrangement with the keyboard and the menu. Check placement, matching padding and border, and exact source after one Undo.

## Changing appearance or replacing content

Use separate named operations for layout changes and content replacement.

- **LYT-018 (agreed)** Layout and appearance operations include selecting the page layout (LYT-008, LYT-015), changing the document `theme`, and adjusting padding, spacing, alignment, borders or classes in the Properties panel.
  - Write only the page settings' `layout`, the document settings' `theme`, or the selected tags' `style` and classes. Preserve all element text, counts and order, IDs, `slot=`, notes, comments and unrecognized lines byte for byte.
  - Keep content assigned to slots absent from the new layout and render it according to LYT-002 and LANG-007.
  - One Undo restores the exact earlier source.
  - Switching to or from two-column Title and Body wraps or unwraps the body in two `[col:]` elements per INS-009 because it also changes body structure. When a column tag carries any attribute, such as ID, class, `slot=`, `style`, `weight` or size, preserve the columns and write only the layout.
  - Column dividers follow LANG-023 by writing `ruled` on the first column and removing it from the others. Applying a TBL-008 table style class can wrap a bare Markdown table in `[table …]`.
  - Test: Unit coverage compares source outside the targeted settings and tags. E2E changes the layout three times, switches theme and adjusts padding on a page with content. Verify body, notes and IDs remain, with one Undo per change.
  - Principle: Use visible conditions and one source of truth. Appearance and layout operations write targeted attributes and settings while preserving content and structure.
- **SLD-024 (agreed)** Offer Replace with Copied Page in the slide list's context menu, the phone page strip's long-press menu, and the command palette.
  - Replace the selected page's content, including speaker notes, with the single clipboard page's content after its settings (SLD-015). Preserve the target page's position and settings such as `layout`, `paginate` and `skip`. Ignore clipboard page settings and report when the target layout differs. Omit and report a leading document settings block (`===`) as in SLD-015.
  - For an empty clipboard page, write one blank line after the boundary or settings and before the next page boundary. On the final page, preserve the file's terminal newline. Preserve LF or CRLF and the BOM. With no source difference after replacement, leave the source and Undo history alone.
  - Number conflicting IDs using SLD-015. Preserve content for unavailable `slot=` names and render it under LYT-002.
  - Leave the document unchanged and report why if the clipboard is empty, has multiple pages, cannot be parsed as a page, or browser permission is denied.
  - One Undo restores the exact page source.
  - This command has no shortcut.
  - Test: Unit coverage checks settings, omitted document settings, empty pages, notes, numbered IDs, CRLF, unreadable input and two pages. E2E copies a page and replaces another with right-click, verifying retained page number and layout, changed content, exact Undo and denied permission. On phones use the page strip's long-press menu and verify exact Undo.

## Arranging cards in flow

Cards can flow without explicit positions, using inner padding, spacing between children and content-sized height. Write a card with `[box:]`, padding with `style="padding: …"`, and rules with side properties such as `border-top` or `border-left`.

- **LANG-033 (agreed)** Cards placed without positions line up their gaps and heights through `gap` in the parent's `style` and the rule that splits fill what is left of a parent of set height.

  **How to write**

  Write `gap` in the `style` of the element that holds the cards (`[main style="gap: 24px": …]`). To place them across, use `[col:]`.

  **Details**

  - Per-element flow gap: `gap` in the `style` of an element without a split is the gap between the elements of its direct flow (in place of the theme's flow gap, `--koma-flow-gap`). When written, the element's inner padding is not a minimum (more `padding` on a card does not change the gap between cards). In an element with a split, it is the gap between areas (LANG-023). PowerPoint and HTML keep the gap as drawn.
  - A split across in a parent of set height fills what is left: besides an element with `h`, in an area of a split down that shares height and in the flow directly on a page (when the split across is that flow's only item), the split across fills what is left of the parent's height. Columns side by side take that height, and a column's only box with a surface stretches to the column's height (LANG-023).
  - Koma has no run that wraps to fit the number of children.
  - A split across with a column holding only one picture does not fill what is left in a row's area sharing height or in the flow directly on a page; the picture is drawn at the column's width (LANG-023). A picture keeps its aspect ratio, so it is not stretched. Inside an element with `h`, it does fill what is left.

  - Test: Unit coverage checks per-element gaps and padding minima and the height of horizontal splits in the three parent types. E2E compares a two-column, three-row flow of cards against positioned cards within 1 px at the row tops and border ends. A padding change affects only card height. Verify positions in PowerPoint.
  - Principle: 2 (fix through general rules). Filling the remaining height of a fixed-height parent uses the same rule regardless of column contents (LANG-039).
