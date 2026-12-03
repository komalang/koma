# Flow columns

Status: **Agreed** (notation A). The requirements below are agreed and implemented. They change neither `[col:]` and `[row:]` (LANG-023, LANG-039), nor `+++` (LANG-003), nor fitting (LYT-017) outside flow columns.

Flow columns let the content of one element run down a column and continue at the top of the next, as in CSS multi-column layout. They serve exercise sheets, answer explanations, handouts, cheat sheets and two-column reports. A split with `[col:]` places separate boxes side by side; flow columns divide one flow. The sample in [`examples/worksheet`](../../examples/worksheet/README.md), in English and Japanese, uses them; the gaps the first prototype found are listed at the end with what became of each.

## Notation options

| Option | Source | Assessment |
| --- | --- | --- |
| A. CSS on the container (chosen) | Theme or document CSS: `ws-sheet { columns: 2; }`, `page.two-col { columns: 2; }`, or `style="columns: 2"` on one element | Standard property names and meaning. The source names what the element is; the theme decides that it has columns. No new syntax |
| B. A Koma attribute, `[box columns=2:]` | Attribute on the element | A second spelling of the CSS property with no gain (principle 4) |
| C. A reserved word, `[flow:]` or `[multicol:]` | New element | Names a presentation, not what the content is; conflicts with the role of reserved words (LANG-007) |
| D. A page setting, `columns: 2` in `---` | Page YAML | Page settings carry no CSS (LANG-020); `page.class` in CSS already selects pages |

## Requirements

- **LYT-019 (agreed)** An element or page whose CSS sets more than one column (`columns`, `column-count` or `column-width`) lays out its flow in CSS multi-column columns instead of one vertical flex.

  **How to write**

  Set the columns in the theme's or the document's CSS on a tag, a class or `page`. The content is written in source order as usual.

  ```koma
  ===
  type: article
  size: A4
  css: |
    box.two-col { columns: 2; column-gap: 24px; column-rule: 1px solid #8a929b; }
  ===

  [box .two-col:
    # Problem 1

    Text that runs down the first column and on into the second.
  ]
  ```

  **Details**

  - Containers: `box`, `callout`, `shape`, custom tags extending them, slots (`main` and the others), and `page` (the flow directly on the page, LANG-008). `col` and `row` keep LANG-023 and LANG-039; columns inside a `[col:]` are written on an element it holds.
  - Koma switches the container's display itself. Authors never write `display`; a `display` written on a Koma element is not part of the public styling surface (THM-001). The CSS is known only once it applies, so the drawing reads the computed column count and width and marks the container; the mark lays it out the same way on the canvas, in presenting, HTML, PDF and images.
  - Inside the container, what it holds is laid out in reading order, down the first column and then the next. The container's own gap (LANG-033) is the space between the items one under the next, and `column-gap` is the space between the columns. In CSS a theme's `gap` sets the column gap too, as it does on any multi-column container; a theme writes `row-gap` for the space between items alone (THM-032).
  - The rule is the same on the canvas, in presenting, HTML, PDF and images. Nothing depends on the number or kind of the items.
  - Principle: 1 (standard first) / 4 (one way to set a value). CSS multi-column already names the concept and its values; Koma adds only that a Koma element becomes a multi-column container, since its default flow is a flex column, where CSS ignores `columns`.

- **LYT-020 (agreed)** An item in flow columns crosses all columns with `column-span: all`, and stays whole with `break-inside: avoid`.

  **How to write**

  `.span { column-span: all; }` in CSS, then `[figure .span: …]` or `[ws-topic .span: …]`. A theme writes `break-inside: avoid` on the tags that must not split, such as a problem box.

  **Details**

  - `break-inside: avoid | auto`, `break-before` and `break-after` with `column | avoid | auto` apply to items in flow columns. `page`, `left`, `right` and the other page values do nothing, because a page ends at `+++` and content never continues on the next page; they are reported as `bad-value` (warning) and kept, in an element's `style` and in the document's CSS.
  - A spanning item splits the flow into column sets above and below it, as in CSS. It may stand anywhere in the flow; a header written first spans the top of the page.
  - Text in an item without `break-inside: avoid` may continue in the next column. An item that splits keeps one identity for selection and editing (LYT-022).
  - Principle: 1 (standard first). Use CSS Fragmentation and multi-column names directly; there is no Koma spelling for spanning or keeping.

- **LYT-021 (agreed)** Flow columns fill the height their container is given, and what does not fit is reported, not shrunk and not carried to another page.

  **How to write**

  Write the container directly on the page or in a slot; it takes the height left in its parent, as a column of LANG-023 does. A positioned container uses its `h`. `column-fill: auto` fills each column before the next; `balance` (the default) evens them out.

  **Details**

  - Height: in a parent with a height of its own, the container fills what is left below the items before it. Elsewhere its height comes from its content, and its columns are balanced whatever `column-fill` says; `koma check` reports `column-fill` on such a container as `column-fill-unused` (note).
  - Overflow: an item that would start beyond the last column is reported by `koma check --layout`, the canvas and export as `column-overflow` (warning), naming the item and the container, with “shorten the content, reduce the space after an item, or move items to a new page with `+++`”. The drawing shows the overflowing items clipped at the container's edge, never as columns outside the page.
  - Height in a flow: the container's own CSS `height` does not stop it filling what its parent leaves; a container of a fixed height is placed with `x`, `y` and `h`.
  - Fitting: LYT-017 does not reduce text inside flow columns, nor in a slot or box that holds them: what does not fit there is reported (`column-overflow`, or `overflow` for the rest), not made smaller.
  - Principle: 2 (solve the general case) / 3 (make conditions visible). One height rule for every container replaces per-theme pixel heights, and overflow is reported where the author can act on it.

- **LYT-022 (agreed)** On the canvas, a flow-column container is selected and edited like a box, and the items it holds are selected, edited and reordered in reading order.

  **Details**

  - GUI: A first click selects the container, or the item under the pointer when the container is already selected (LYT-005). The selected container shows its column boxes and gaps as faint guides; the column rule is drawn as the theme writes it.
  - GUI: An item split across columns is one selection outlined in each column it occupies. In-place editing (BOX-001) moves the caret across the column boundary in source order.
  - GUI: Dragging an item inside the container moves it in source order, with the drop line between items in reading order, including across columns. It never writes `x` or `y`; Alt-drag out of the container makes it free and writes `x` and `y` (LANG-008). Each move is one undoable edit.
  - GUI: Properties shows Text columns (count, gap and rule) for a selected box, callout, custom tag or slot, which becomes a container with a count above 1. A change writes the container's `style` and leaves theme rules untouched; when the column count comes from the theme, the field shows the theme's value and offers no reset beyond removing the written `style`.
  - GUI: A container with `column-overflow` shows the problem badge on the container, and a dashed outline on it and on the first item that does not fit.
  - Test: E2E covers selection, an item split across columns, keyboard caret movement across the boundary, reordering across columns with Undo and Redo, writing the Text columns fields, and the overflow badge.
  - Principle: 3 (make conditions visible) / 6 (name the concept directly). Columns are drawn and edited as what they are, a flow in reading order, rather than as positioned boxes.

- **LYT-023 (agreed)** PDF, HTML and images draw flow columns as the canvas does; PowerPoint writes each item at its drawn rectangle, or refuses when an item is split across columns.

  **Details**

  - PDF uses the same browser drawing as the canvas (EXP-001): positions match within 1 px and the text stays vector. Paper size follows PAGE-005.
  - PowerPoint: PowerPoint has no flow columns between separate shapes. When no item is split across columns, write each item as its own shape at the position and size it was drawn, in reading order, and draw the column rule as lines; editing the text there no longer reflows into the next column, and the export notice says so. When an item is split across columns, refuse with `pptx-limit` naming the item, and suggest `break-inside: avoid` or HTML and PDF. This replaces today's refusal of every CSS column (`pptx-limit CSS text columns`).
  - PowerPoint: native text columns (`numCol`, `spcCol`) are not written.
  - Test: Unit covers the PowerPoint decision and refusal message. E2E compares canvas and PDF positions of the prototype's items and checks one PowerPoint export with whole items.
  - Principle: 5 (one sentence across outputs). One drawn layout is the source for every output; PowerPoint keeps it where it can and refuses where it would silently differ.

- **THM-032 (agreed)** A theme or document may write the multi-column and fragmentation properties of CSS on Koma elements and `page`, and authored block margins between items in a flow are kept.

  **Details**

  - On a container: `columns`, `column-count`, `column-width`, `column-gap`, `column-rule` and its `-width`, `-style` and `-color`, `column-fill`. On an item: `column-span`, `break-inside`, `break-before`, `break-after` (LYT-020).
  - `gap` and `row-gap` written in theme or document CSS on an element set the space between what its flow holds, as `style="gap: …"` does (LANG-033); `gap` keeps its CSS meaning on the element too, so on a multi-column container it also sets the column gap.
  - `margin-block-start` and `margin-block-end`, and the block sides of `margin-top`, `margin-bottom`, `margin-block` and `margin`, written on an element (not on a Markdown part or the page) add to the gap before and after it, in every flow, not only in columns. This is how a theme leaves answer space after a problem. A `margin` whose sides a variable may stand for is applied as written.
  - Ruled lines are written as ordinary CSS, such as a `repeating-linear-gradient` background on the container behind items with a background of their own. There is no Koma-specific ruling property.
  - Pseudo-elements and counters (`::before`, `counter-increment`) stay outside the public surface; numbers such as “Problem 1” and “(1)” are written in the source.
  - Principle: 1 (standard first) / 4 (one way to set a value). Theme CSS uses the CSS properties that already define this layout; the gap and margin changes make theme CSS reach what `style` already reaches.

## Test plan

- Unit: container detection for each container kind and `page`; `col` and `row` unchanged; the reading order of items; `bad-value` for page-break values; `column-fill-unused`; the PowerPoint decision.
- Browser: the prototype at A4 portrait in canvas, HTML, PDF and PNG within 1 px; spanning header and figure; `break-inside: avoid`; `column-fill: auto` filling the first column; overflow reported and clipped; LYT-017 unchanged on a slide whose `main` holds no columns; Japanese text with phrase breaking in narrow columns.
- E2E: the LYT-022 canvas items above; save, reopen and Undo keep the source byte for byte.
- Regression: every `examples/` and gallery document draws as before, as none of them sets columns.

## Gaps found in the prototype

Ranked by impact, with what became of each. The sample is `examples/worksheet/worksheet.koma`.

1. **No supported flow columns.** Resolved by LYT-019. `columns: 2` on a custom tag works only with `display: block` in theme CSS, which no rule covers. Without `display: block` the columns are ignored (Koma elements are flex columns). LYT-019.
2. **No definite height.** Resolved by LYT-021. `column-fill: auto` needs a height. `height: 100%` works directly on the page; `flex: 1` does not, and the same container inside a `[col:]` collapses and spills into columns beyond the page edge. LYT-021.
3. **Overflow is reported with the wrong advice.** Resolved by LYT-021 (`column-overflow`). `koma check --layout` reports `overflow … make box larger with w and h`; the drawing puts extra columns off the page without a sign on the canvas. LYT-021.
4. **Authored spacing is ignored.** Resolved by THM-032; the sample's transparent border and inset shadow are gone. Built-in rules set item margins to 0, and theme `gap` does not reach an element's own gap (only `style` does). Answer space needs a transparent `border-bottom` and an inset `box-shadow` for the frame. THM-032.
5. **PowerPoint refuses the whole document.** Columns: resolved by LYT-023. The sample's ruled gradient background is still refused, as any gradient is. Before: (`pptx-limit CSS text columns`, and separately the gradient background and double borders). LYT-023.
6. **Tag names need a hyphen.** Kept: LANG-007 holds for custom tags and no short reserved words are added. `[problem:]`, `[topic:]`, `[step:]`, `[key:]` and `[note:]` cannot be custom tags (LANG-007); the prototype uses `ws-problem` and the like. Short names would need reserved words. Decision only; no change proposed.
7. **No automatic numbering.** `::before` and counters are refused by theme CSS checks, so “Problem 1” and “(1)” are typed. Kept as is (THM-032).
8. **Theme problems are hidden from `koma check`.** Without `--layout`, `koma check` on the document does not load folder-theme CSS problems, and `koma check theme.koma` accepts an unsupported selector with exit 0. With `--layout`, one bad rule disables the whole theme, so every custom tag becomes `unknown-tag`. Separate CLI ticket.
9. **`boxStyles` in `theme.koma` is `unknown-setting`**, although THM-025 names it, so the classes have no display names. Separate ticket.
10. **An empty span is not read.** `[ ]{.blank}` stays literal text; a fill-in blank needs text inside. Minor.
