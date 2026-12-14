# Parser and Koma AST boundaries

The parser, linter, formatter and Koma AST need no separate product names. Use the [CLI](../spec/cli.md) entry points `koma lint`, `format`, `check` and `parse`. Code identifiers such as `parseKoma` are implementation names.

Status. The parser and written tree are implemented in TypeScript. The app's Koma read path projects the written AST into semantic and display data. The tree's promised shape is versioned and `koma parse` is a regular command (see Public contract). Rust and Wasm remain options for measured needs.

## Written syntax and positions

The [Koma AST specification](../spec/koma-ast.md) describes the unist 3 tree. Source is authoritative. The parser represents authored boundaries and original positions, while layout, slots, generated regions and output are separate. A syntax tree is not a second editable document.

- Use unist `type`, appropriate `children` or `value`, and source `position`. Canonical language fields belong on their specified nodes. Adapter scan metadata can use unist's `data`. Do not invent ranges for generated values or recovered delimiter characters.
- Positions are half-open with one-based line and column and zero-based UTF-16 offsets in the exact parser input. One tab is one unit. CRLF occupies two units and advances one line. A BOM in the parser input has a position. File I/O may remove the BOM and normalize line endings. Convert positions explicitly where the original file is needed.
- On LF input with a complete, continuous scanner line index, reuse its offsets. Fall back to full indexing for CR or incomplete scan information. The index belongs to this source revision.
- Preserve ordered tag tokens, duplicate attributes, original quotes and delimiters, comments, unknown settings and malformed source. Derive attribute name and value spans from the raw assignment and its equals position. Keep typed meaning outside the tag.
- Preserve a multiline element's physical opening and closing lines, including indentation and trailing space, closing bracket position and same-line content. Body and fence nodes keep original text and classification. Physical line, AST and writer ranges may differ.
- Complete YAML settings have an authored scope, delimiter-inclusive range and body range. Keep raw value locations and original lines, including duplicate and unknown keys. Preserve unfinished sections separately so later page parsing can recover.
- Document `css:` remains a YAML value under the document settings. Keep the original positions of CSS lines and share document scan classification between projection and highlighting. A root `:::` line is reserved and reports `misplaced-scoped-block`.
- Notes use the scanner's authored boundaries, body and closed state. Keep page and element markers inside notes as content. Recover at a real page boundary. Exclude a closing line's CR from the section range where required and restore the physical line when projecting. Do not revive retired syntax as an alias.
- Page nodes use scanner boundaries. Only explicit boundaries get a boundary node. The implicit first page starts without a synthetic delimiter. Document settings and leading nonpage comments can remain at root. Page range and body preserve source through the next boundary or EOF, including unfixed syntax. The shared language rules define how footnote definitions project.
- `parseKoma(source)` returns the written tree. `parseWithDiagnostics(source)` adds scanner and YAML diagnostics in source order, with code, severity and source range. YAML diagnostics use the reported position, not an invented error length. Unknown settings and resolved value errors belong to semantic checks.

The projection follows sections in source order. It uses classified existing lines, containing element and boundary information without reparsing the whole file. It shares the authored footnote definition recognizer and delegates reference numbering and placement to the resolver. Preserve ambiguity and revision checks for editing. The tree and diagnostics can round-trip as JSON. Serializing the tree alone is not a guarantee of byte-exact source reconstruction.

## Public contract

The tree reaches other programs two ways: `koma parse --json` (CLI-011) and the library's `parse` (REL-004). Both promise the shape of KAST-001 to KAST-003 under one AST version (KAST-004).

- Version the shape, not the schema's leniency. Each AST version has a closed schema at its own address, `koma-parse-v<n>.schema.json`, and any change to the promised shape, even an addition, takes the next number. An open schema that allows unknown fields was rejected: it cannot express a new node or line kind without also opening the enumerations, so it would validate almost any tree, catch no mistakes, and let a reader meet a kind it cannot handle without warning. The number is an integer apart from the language version, because notation can change meaning without changing the tree's shape and the other way round.
- Print only the promise. `koma parse --json` leaves out `data`; the library's tree keeps it, typed as an opaque object, because reading meaning needs it.
- One declaration file. `packages/koma/index.d.ts` is written by hand and stands alone, so the package needs no type dependency and exposes no internal module. Unit tests hold it to the runtime exports and to the schema, and the pack check compiles a consumer against the installed package.
- No `@komalang/ast` for now. A type-only package would add a second version line and release step for one declaration file that a consumer already gets with a type-only import. Revisit it when a second implementation (such as Rust or Wasm) or a host that must not install the CLI's dependencies needs the types alone; it would then be generated from the same declaration file.

## Revision-checked document operations

A shared edit function consumes source, base revision, operation and target, then returns the smallest applicable difference or a refusal. Hosts recheck identity and revision at adoption, and use their existing history, IME, storage and conflict mechanisms. Direct source typing permits incomplete input. Structured edits protect unaffected ranges, order, quoting and comments.

`editText` currently checks attribute edits in the shared language core. The CLI uses the original file version and rechecks before replacement, and accepts authored IDs and page/slot locators. The browser appearance-group writer also uses revision-bound ranges. Other readers and writers use the relevant shared source, solver or host-owned entry points. This remains an incremental API boundary.

For an anonymous element, accept an exact `{ range: { from, to } }` in the supplied revision's UTF-16 source. Compare the whole source-owned element range, excluding pages, generated regions and incomplete candidates. A CRLF reader range can include the trailing CR and need not equal an AST bracket range. A stale version returns `stale`. No exact element returns `no-target`. Success uses `setAttrs` and returns a tag-only change without performing I/O. Host revisions advance after edits even when text returns to the same bytes.

In browser appearance-group editing, capture source, MainDocument, selection, page, revision and edit eligibility, and convert the page-relative range through `slide.from`. Verify the same conditions after waiting. Reject partially resolved or overlapping changes. There is no await between final acceptance and the single history write. Existing native, other attribute and reorder writers keep their current entry points. Tests cover anonymous and named targets, nested and unrelated pages, stale selection or source, Unicode, BOM and CRLF, Undo/Redo and disposal. This is separate from native and actual IME acceptance.

## Diagnostics and formatting

`check` and `format` share the language contract with Source. Check keeps source unless explicitly writing. Format adjusts safe structure, keeps unknown or incomplete input, and is idempotent (CLI-004, CLI-010). GUI formatting is one history operation. CLI owns stdout, write mode and file replacement. Layout, external assets and themes add context-dependent diagnostics outside the parser.

Formatter ranges refer to its input, usually the normalized editable text in a file host. The `skipped` ranges describe pre-format input. Check BOM and LF/CRLF, surrogate pairs, combining text, Japanese, unknown and incomplete syntax, unchanged reads, and equal results from the app and CLI formatter. Basic Node and DOM tests do not establish complete native editing and save acceptance.

## Repository and host responsibilities

The primary implementation, specification and conformance tests share the workspace. The parser does not depend on network, picker, file I/O, GUI or rendering. KomaDocs, the CLI and VS Code are hosts. They own permissions, file operations, history and output. An independent implementation must satisfy the same source and failure contracts. Consider separating stable packages when their API, versioning, tests and release responsibilities are ready. See [the language and app boundary](language-boundary.md).

## Runtime path and verification

Display, editing and presentation consume the model computed from Koma AST. The retired Markdown document tree and master system have no active app path. Explicit Markdown import and raw recovery of old drafts remain distinct from opening them as editable legacy documents. Speaker notes use their CommonMark path. Embedded syntax highlighting has the narrow lexical boundary documented in ADR-0018.

`editorDeck`, `buildKomaDeck` and CSS highlighting share one `SourceAnalysis` per CodeMirror document revision. Source edits, Undo/Redo and replacement invalidate it even for equal text. Theme, selection and highlighting-only redraw can reuse it. Keep weak references owned by the live state, with one scan and at most one lazy AST for the current revision. Separate editors and CLI invocations use their own analysis. Fragment tokenizing and parsing languages inside a region are separate work. Copy only small ranges needed by model projection. Render reuses compatible slides (RND-014).

Cover source locations and recovery with fixtures containing BOM, LF and CRLF, comments, unknown and incomplete data, duplicate attributes, tabs, Japanese, bidirectional text, combining characters and emoji. Verify reader equality, AST serialization, diagnostics, render and output, plus source preservation, selection, editing, saving and reload. The [shared analysis test](../../src/editor/live/shared-analysis.test.ts) checks one complete scan per revision and no additional scan for CSS highlighting. [Source analysis tests](../../packages/koma/src/core/model/koma-analysis.test.ts) cover original range preservation.

An incremental parser would require deep equivalence to full construction under generated and targeted edits. Page boundaries permit limiting future scans, but document settings, ordering, page numbering, global diagnostics, cross-page IDs, inherited logos, CSS and last-page recovery remain global. Rebase all positions consistently and protect reused mutable data from later projection. Add focused equivalence for boundaries, settings, footnotes, IDs, logos, skip and timing before adopting incremental reuse.

Measure syntax, projection, resolution, language bridges and rendering separately using [the reproducible benchmarks](../../bench/README.md). Do not infer typing latency from retained heap or Node speed. The 200-page source benchmark can exceed the 50 ms warning threshold on an edit. Preserve correctness, source positions, diagnostics and save recovery before optimization. Actual browser and IME performance and a decision on Rust or Wasm require their own evidence.
