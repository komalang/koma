# Koma language revisions

Current rules live in [Language](../spec/language.md), [Semantics](../spec/language-semantics.md), [Layouts](../spec/layouts.md), [Source](../spec/language-source.md) and [Rendering](../spec/render.md). This record keeps the rationale for changes. Git preserves earlier spec text.

## Retired syntax

The language uses its current syntax. Once a compatibility bridge is retired, old forms receive ordinary diagnostics such as unknown setting or unknown at-rule. Formatting and automatic fixes preserve unsupported source instead of migrating it.

- Automatic numbering changed from `@page-number { … }` to the reserved selector `page-number { … }`, including inside `@layout name { … }`. Use `page { … }` for pages. Both `@page-number` and `@slide` are unknown at-rules (LANG-026).
- Koma 0.2 reads only the spaced tag form `[box #id .card:`. The joined 0.1 form is held and reported as `joined-tag` with one fix. One spelling lets the canvas, tidying, agents and people write and find the same form (LANG-004). Koma 0.2 also gives a figure caption one place: a caption on both sides of what is shown is `figure-caption-split`, and an element a figure does not show is `figure-child-unsupported`, both errors (LANG-034). `koma check --write --unsafe` writes the fixes for 0.1 text; [Diagnostics](../spec/language-semantics.md#diagnostics) explains reviewing its changes and what is edited by hand.
- Page timing uses `duration:`. The former `time:` emits `unknown-setting`. The alias, renamed-setting fix and automatic UI rewrite were removed (LANG-029, PRS-008).

## Attribute values

- LANG-036 gives values lexical types. Bare words, numbers, percentages, unit-bearing numbers and hash values may omit quotes. Consumers such as Properties, highlighting and edit tools can share the type instead of reparsing source independently. An unsupported unquoted scalar still takes effect as a string and receives `invalid-unquoted-scalar` with a quoting fix.
- LANG-037 uses comma-separated parenthesized tuples. Expressions such as `(0, 2 * pi)` and negative values are unambiguous and match familiar list syntax. Square brackets belong to elements. Arity is defined by each attribute.
- One lexical hash role handles both colors and references because `#abc` can mean either. Interpretation follows the attribute, as in `from=#abc`.
- Quoted whitespace lists once had a migration path to tuples. That bridge and its `legacy-list` diagnostic were retired before the initial release.

## Figure, image and chart elements

- LANG-034 made `[figure]` a captioned container and separated `[image]` for the pixels and its `src`, `alt` and `crop`. Size, placement and appearance belong to the figure. Charts and diagrams can also carry captions. Use `[image]` alone without a caption.
- LANG-035 assigns one body grammar per element name, based on whether it contains children, Markdown or raw text.
- An earlier bridge read `[figure src=…: Caption]` and offered the `legacy-figure` rewrite. It preserved appearance through a shared internal figure model. The bridge and its diagnostic were retired.
- Render `[chart]` (CHT-001 through CHT-006) with the in-house SVG renderer. A chart library would add transfer cost while leaving theme and PowerPoint adaptation work. PPTX uses native editable charts and embeds a workbook for Edit Data.

## Shapes follow their outlines

- LANG-041 replaced overlapping circle and decorated-box concepts with `[shape type=rect|ellipse]`. The outline determines the text rectangle, connectors and PowerPoint geometry. A box remains a content and flow container.
- Use `type` as with charts and an explicit `radius` measured against the shorter side. CSS clipping alone does not define the corresponding content rectangle or PowerPoint round-rectangle adjustment.
- The temporary migrations for `[circle]` and `[box shape=…]` copied the geometry into the shape model. The `legacy-circle` and `legacy-shape-attribute` bridges were retired.

## Theme frames come from examples

THM-011 replaced a separate `slots:` map with the position and size of authored example elements. Moving a frame edits `x`, `y`, `w` and `h` just like normal editing. Only explicit `slot=`, built-in slots and declared custom tags define a frame. The former `slots:` setting is unknown. `packages/koma/src/core/themes/frames.golden.json` records built-in frame values and order.

## Page boundaries

- Use `+++` for page breaks. `---` opens settings without guessing from following lines. A misplaced settings delimiter reports `misplaced-settings`. The distinct boundary lets the parser recover after an unclosed element.
- Page CSS uses selectors such as `page.class-name` in document CSS and the page's `class` setting.
- Reserve text after a boundary for future attributes and report `delimiter-text-reserved`. The delimiter count has no meaning beyond recognition. Formatting normalizes it to three. Note opening lines can carry attributes, with none currently defined.
- During 0.x, changes of meaning are reserved for minor releases. 0.1.0 is the first public release.

## Body and format

- Length attributes require a unit. Bare numbers no longer imply percent and receive `missing-unit`.
- Use `[col]` and `[row]` instead of the old horizontal `row` and vertical `stack` flags (LANG-023).
- Draw eligible bare text at page level as an in-flow box under LANG-008.
- A multiline body treats up to two spaces per nesting level as structural. Preserve excess spaces. A single-line tag treats at most one space after the colon as syntax.
- Canonical emphasis uses `*`, `**` and `***`, including adjacent digits such as the emphasized 3 in `2*3*4`. Preserve existing source.
- All source elements have an outer `div.koma` (LANG-017).

## Names and layouts

- Use `label` for a short context label. The `subtitle` slot can appear on any page and belongs with the title. Covers have `authors`, `affiliations` and `date` slots.
- The `layout` vocabulary uses `content` for the former `title-body`. Removed layout names, including standalone special cases and the old column aliases, report `unknown-layout`.
- Reserve footnotes the width remaining beside the page number. Page number right and bottom margins use the same logical pixels.
- Add document logos (LANG-025) and explicit footers. A blank layout no longer hides the logo implicitly.
- Provide Reset Slot Placement separately from placing a free element back in a slot.

## Syntax color and the core tree

- Direct slot prose uses standard text color and weight. Public Markdown and YAML roles give syntax colors and distinguish YAML value types. Speaker note boundaries have their own subdued treatment.
- Retire `readCore` and `printCore`. The `.koma` source remains authoritative.
