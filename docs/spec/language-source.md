# LANG: Koma source

How Koma source is kept, written back and tidied: the round trip between drawing and text, the colours of its syntax and its standard form, and text that only looks like an attribute. They are part of the Koma language; the [source pane](source.md) is KomaDocs' editor for it.

## Round-trip and selection identity

- **LANG-014 (agreed)** App writeback changes only the source ranges touched by explicit operations. Preserve comments, whitespace, abbreviated forms and unknown attributes. Move geometry updates only the written axes. Refuse an insertion at the end of an unclosed code or math block and explain how to close it.
  - Test: Local difference, unclosed refusal and successful retry after closure.
  - Principle: Keep edits local to the source ranges the user changes.
- **LANG-015 (agreed)** Manual editing, GUI placement, external source edits, further GUI placement and save/reopen retain untouched geometry, prose and structure.
  - Test: Run the complete round trip on two pages.
  - Principle: One acceptance flow checks preservation across manual editing, GUI changes, external writes and reopening.
- **LANG-016 (agreed)** Follow elements by source ranges and provenance. Deleting the authored boundary invalidates selection even if equal text or ID returns. Known source moves and their history preserve identity.
  - For a clean Web import, require the same page, parent and tag boundary and match a unique authored ID, unique standard top-level slot, or unchanged unique anonymous source under the same parent. Verify page correspondence, including anonymous pages. Clear ambiguous, duplicate or deleted selections. An unknown native snapshot, merge or conflict cannot establish identity. A confirmed native writer response can preserve selection. See [Selection source transactions](../adr/selection-source-transactions.md).
  - Test: Source insertion, opposing edits and ambiguous replacement with preserved or cleared selection as applicable.
  - Principle: Use visible source structure and stable provenance when an edit changes the tree.

## Syntax highlighting and formatting

- **LANG-018 (agreed)** Use the shared parser's scanner and ordered tag tokens to classify settings, key and value roles, boundaries, names, IDs and classes, attributes, comments, prose, code, math, notes and memos (LANG-048). CSS inside quoted style and document `css:` uses its public roles. `:::` is not a CSS delimiter. TeX highlighting is limited to real math. Preserve existing lexical highlighting for authored Markdown without changing its rendering.
  - Apply the same roles in the app, VS Code and static source examples, with the host theme controlling colors. Web uses existing `--ui-syntax-*` tokens. Directive names and YAML booleans or null use directive color. IDs and classes use selector color. Page, settings and note delimiters use mark color at weight 600, compared to ordinary brackets and separators at 400. Koma role names may be colored while direct slot text remains normal color and weight 400. Notes and memos retain their own body roles and delimiters. Mark reserved delimiter tails with muted color and diagnostics.
  - Inside notes, mark spoken prose with its ordinary note role, stage directions with quiet delimiters and a muted label, and unspoken blocks with a separate muted role. Use LANG-004 boundaries and retain the comment role inside blocks. VS Code uses the shared semantic roles and excludes brackets in notes from its bracket-pair colors.
  - Public CommonMark/GFM roles and the existing YAML CST classify complete supported content. Distinguish numeric and string tag values and preserve literal incomplete text, quoted numbers and unknowns. CSS declarations distinguish properties, units, values, functions, colors, custom properties, punctuation and important. VS Code adapts standard scopes rather than replacing the user's theme. Preserve exact UTF-16 positions.
  - Keep decorations mapped during IME and retokenize on commit. Use the scanner to isolate fences, notes and unfinished regions, and reuse unchanged page tokens.
  - Test: Roles, literal brackets, syntax agreement, fences, malformed source, page and whole-file comparison, shared samples and readability in both appearances.
  - Principle: Source colouring reflects the same syntax that the parser recognises.

- **LANG-019 (agreed)** The standard form is the set way of writing `.koma` that only explicit tidying writes.

  **How to write**

  Tidy with `koma format --write`, `koma check --write`, or the app's Tidy. Saving and reading never tidy. `koma check` reports source not in the standard form as `not-formatted`. For example, tidying turns `[box .card x=10%: content]` into three lines: `[box .card x=10%:`, `  content`, `]`.

  **Details**

  - Tidying is one API (`formatKoma`), run only on an explicit action. Existing documents are never rewritten in bulk.
  - **Tags and structural lines**: an element's tag ends with `:` (LANG-005). A line without `:` is text or a held-back element shape, so tidying never adds `:` and leaves the line as written (that would change its meaning; the user adds it with the `missing-colon` fix). The words of a tag are separated by one space, attributes are reordered in the order of FMT-009, the `:` is attached to the tag's last word, and one space comes before the content. Attribute values lose the quotes of a value of a kind, gain quotes on unquoted text of no kind, and lists are written `(a, b)` (LANG-036, LANG-037). Trailing spaces on bracketed structural lines are removed. `===`, `---` and `+++` are made three characters, while the reserved characters after them and the inside of YAML (including the value of `css:`) stay as written. Only bracketed structural lines are indented, two spaces per depth.
  - **Multi-line elements**: a multi-line opening that ends with `:` keeps it, and one without it never gets it. A multi-line element's body is aligned, from the line after the opening, to the structural indentation of depth × two spaces, the same as its child elements. Attributes split over several lines are left alone.
    - A closing `]` of a multi-line element at the end of a body line is moved to a closing line of its own, keeping the body's spaces and meaning. When the meaning cannot be kept, the line stays as it was.
    - Body text following a multi-line element's opening line moves to the next line, keeping the meaning and the body's spaces, with the structural spaces of its depth. When the meaning cannot be kept, the line stays as it was.
  - **One-line elements**: an element whose tag has no `key=value` attribute and whose content is a single run of ordinary text stays on one line (`[title: …]`, `[box .tint: a word]`, `[callout: a word]`; a tag with only an `#id` or classes counts as having no attributes). An element with content whose tag has even one `key=value` attribute is not kept on one line, even when its content is one line: the opening line ends with `:`, the content goes on the next line indented one level, and `]` stands on its own line at the original indentation (three lines: `[table src="…":`, the text, `]`). An empty one-line element puts `]` right after the `:`, with no space (`[image src="…":]`, `[title:]`); reading accepts `: ]` with the same meaning. An empty element written over several lines, such as body, stays as it is. Content with Markdown structure such as emphasis, links, images or math is expanded into separate opening, content and closing lines. Only the structural indentation a line lacks is added; extra is never removed. A one-line element is written with the syntactic one space after the colon and the body exactly as read; spaces in the body are not collapsed.
  - **Comments** (LANG-003): a `;` without a following space gets one, making `; comment`. A `;` line with nothing after it, a line that already has a space (or tab), and a line of several `;` such as `;;` stay as written. Indentation, as in the body, only gets the missing structural spaces. Comments inside notes are not tidied. Keep note opener attributes, inline speech directions, and the whitespace around them (LANG-004) as written.
  - **Blank lines**: one blank line goes right before each page break and settings opening line that standard reading recognises. None is added at the start of the file, and none inside closing markers or protected areas.
    - One blank line goes before and after a `+++` page break. When the page's `---` settings follow the `+++` directly, the same applies: `+++`, a blank line, then the settings. One blank line also goes right after the closing `===` or `---`. Closed notes (LANG-004) get one blank line before the opening `"""` line and after the closing `"""` line, and closed memos (LANG-048) the same around their `:::` lines; none is added at the start or end inside notes, or at the start or end of the file, and unclosed notes keep their surroundings as written. No blank line is added where it would change how the body reads. Existing extra blank lines are not removed. No close or blank line is guessed into an unfinished or invalid YAML block or at the end. An unclosed `---` right after a `+++` is left as written.
  - **What is kept**: every character other than safe opening boundaries, the body's structural indentation and the normalisation of the emphasis recognised by LANG-011; root comments, unknown information, notes and blank lines; Markdown hard breaks; code, math and relative indentation apart from structural indentation and the line split of displayed math; line ends and the byte order mark. A candidate that would change the meaning, such as a new element arising from the body, is not applied. On a page with an unclosed element, structural lines are protected, and from the unclosed opening on, the source is not changed either, since matching with later closing brackets could change. Unclosed or misplaced YAML or CSS and notes stay isolated and reported; tidying never completes them, guesses, or turns them into body text.
  - **Tabs**: elements are indented two spaces per depth. A line indented with a tab is not read as an element but drawn as text. A line that would be an element at that depth if the tab were read as two spaces is reported as `tab-indent` (warning), with one fix that turns the tab into spaces. Tabs inside the body, fences, `[code:]`, `[math:]`, `[diagram:]`, settings, CSS and notes are not reported. Tidying leaves the line as written.
  - **Displayed math**: written with the opening `$$` and the closing `$$` each on its own line. A line holding only `$$ formula $$` (also as a one-line element's content or an opening line's content) becomes three lines: `$$`, the formula, `$$`. The formula's characters are unchanged, and all three lines take the original line's indentation (or, if it is short, the structural indentation of its depth, by the rule above). The document's line ends are used. Math already in three lines, `$…$` in text, an unclosed `$$`, and a line not read as math (starting `$$ formula` with its close on a later line) stay as written.
  - **Selections**: tidying a selection first widens the lines it touches to the whole elements that hold them.
  - **Invariants**: before and after tidying, the tree read (apart from source positions, the order of a tag's attributes and how the same value is spelled: quoted or not), the reports (apart from `invalid-unquoted-scalar`, which is only about spelling) and the drawing are the same, and tidying again changes nothing.
  - `not-formatted` in `koma check` is measured against this form.

  - GUI: Tidy Source and Tidy Selection are explicit actions with one Undo step.
  - GUI: Page insertion, duplication and settings edits format only affected boundaries. Opening, close, focus and no-op actions preserve source.
  - GUI: Put created page settings after the blank following its separator and add one blank after settings. Removing settings removes the following blank and keeps the preceding one.
  - GUI: Inserted display equations use the canonical form.
  - GUI: Write canonical spacing and quotes. Keep existing attribute order until explicit formatting, and insert new attributes in the FMT-009 position. Geometry updates only changed attributes without splitting lines. New empty tags use `:]`, and a nonempty attributed tag uses separate opening, body and closing lines.
  - Test: Cover displayed math, structural boundaries, LF and CRLF, incomplete and inline cases, untouched source and diagnostic positions, selection, semantic and visual equivalence, idempotence, canonical starter source, GUI insertion and Undo.
  - Principle: 6 (names follow meaning). Use the current style name `tint` (THM-008).

## Braces in front of text


- **LANG-032 (agreed)** A brace written in front (`{.chip: text}`) is not an attribute but text of the body.

  **How to write**

  Attributes in text are written after the text, as `[text]{.class}` (LANG-011). A brace put in front, as in `{.chip: new}`, is drawn as written, as text.

  **Details**

  - Half-width (`{.chip: new}`) and full-width (`｛．tag：新しい｝`) alike get no diagnostic and no automatic fix, and tidying keeps the source.

  - Test: Both half-width and full-width leading brace forms remain plain body text and survive formatting.
  - Principle: Treat a brace block outside a valid attribute position as ordinary source text.
