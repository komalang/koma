# DGM and CODE: Diagrams and code fences

Use normal Markdown fences for diagrams and code. Other viewers can display them using their own Markdown support.

## Diagrams

- **DGM-001 (agreed)** Render a Mermaid fence or standalone `[diagram: …]` as SVG. Invalid diagrams show the source with an error appearance while other slides render (RND-004).
  - Acceptance: Flow, sequence, and state diagrams render. Invalid syntax shows a local error.
  - Test: E2E inspects SVG and error presentation.
- **DGM-002 (agreed)** Load a diagram renderer only for a document that uses it. Show monospaced source until the renderer is ready, then redraw.
  - Test: E2E verifies that a deck without diagrams makes no renderer request.
- **DGM-003 (agreed)** Use strict Mermaid and sanitise the SVG before display (RND-002, ADR-0008). Authored diagrams must not execute scripts or click handlers.
  - Test: Unit safety tests cover disallowed links and event attributes.
- **DGM-004 (agreed)** Use the slide theme's `--koma-*` styles for diagram colours and typography (UI-004).
- **DGM-005 (agreed)** Display written code in the source pane like other code blocks (SRC-002, SRC-003). Display the rendered diagram on the canvas.
- **DGM-006 (agreed)** Preserve vector diagrams in PDF and embed them in PowerPoint (EXP-002). Distributed output contains the illustration and human-readable description. The editable Mermaid source remains in `.koma`. Alt text comes from `accTitle` and `accDescr`, represented as SVG title and description, or defaults to Diagram. Keep source out of the diagram HTML and export. Including editable source would require an explicit option.
  - Test: E2E checks PowerPoint alt text and HTML source omission.
- **DGM-008 (agreed)** Edit a standalone `[diagram: …]` in a diagram dialog, as `[math: …]` is edited (BOX-003). The diagram stays drawn on the slide. The dialog's monospace Mermaid field redraws a preview, keeping the last drawing while the next is drawn, and shows Mermaid's reason when it cannot be drawn. Apply, enabled only for a drawable diagram, changes only the body in one history operation, preserving the opening, attributes, indentation, BOM and line endings. Cancel and Esc write nothing. If the revision changed, offer reopening instead of writing. A Mermaid fence in text is written in the in-place editor as code.
  - Test: Unit body round trip; E2E opens, previews, refuses a broken diagram with its reason, applies in one Undo step, and cancels.
- **DGM-007 (agreed)** Define a language-to-renderer registry. Graphviz and Vega-Lite are candidates when they can work locally. A renderer requiring a server or external executable is outside this design.

## Code fence extensions

- **CODE-001 (agreed)** Write line highlights in the fence info string, such as `ts {2,4-5}`. De-emphasise unselected lines.
  - Test: Unit tests read the range. E2E checks appearance.
- **CODE-002 (agreed)** Use `ts showLineNumbers` to show line numbers.
- **CODE-003 (agreed)** Highlight additions and deletions with the `diff` language or leading plus and minus markers.
- **CODE-004 (agreed)** Use `ts {1|2-3|5}` for successive groups of highlighted lines. Advance them with the presentation steps (FMT-016).

Keep these options in the info string. Other Markdown readers can display the fenced source as ordinary code.
