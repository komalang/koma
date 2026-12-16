# CLI: Command line

The CLI uses the shared language core and the app's exporter. See [the command-line decision](../adr/0019-command-line.md) for the boundary.

## Invocation and results

- **CLI-001 (agreed)** Invoke `koma <command> [file] [options]`. Use `--help` for usage. `koma` has eleven one-word commands: `new`, `import`, `export`, `pack`, `check`, `lint`, `format`, `parse`, `theme` (`copy` and `freeze`), `mcp` and `lsp`. Commands that belong to the KomaDocs app run under `komadocs`: `serve` (CLI-009), `mcp` (MCP-001), and `auth` and `ask` (AGT-010).
  - From the repository use `npm run koma -- <command> …` or `node dist-cli/koma.mjs …` after building. The reserved package name is `@komalang/koma`. Use the local CLI in examples, since bare `npx koma` can fetch a missing package.
  - Exit codes are 0 for success, 1 for unmet conditions such as findings, formatting required, changed revision or missing target, and 2 for usage, I/O and internal failures. Unexpected exceptions exit 2.
  - With `--json`, stdout contains one JSON object with `file`, `digest`, `findings` and command-specific fields where applicable. A digest is the full 64-digit hexadecimal SHA-256 of the original file bytes and is opaque to callers. Failure includes a `reason` such as `usage`, `io`, `internal`, `digest-mismatch` or `no-target`. Send progress and warnings to stderr.
  - Parse options with Node's `util.parseArgs`. The `bin/koma` and `bin/komadocs` wrappers compare the SHA-256 of the installed dependency lock with the one in `dist-cli/build-info.json`. On a recognized mismatch, explain on stderr how to rebuild the CLI.
  - `new`, `lint`, `format`, `check` without layout, and `parse` require neither a browser nor an app build. Load drawing code on demand for rendering operations. Keep CLI and file orchestration outside `packages/koma/src/core/lang`.
  - Test: Cover argv, exit codes, JSON and wrapper fingerprints, missing or unreadable dependency input and unexpected failure.

## Source operations

- **CLI-002 (agreed)** `koma new <file> [--type slide|article|poster] [--size 16:9|4:3|A4|…] [--name name]` creates a new document (PAGE-003, PAGE-004). A slide or article starts with a cover and a second page, with flowing text for articles. A poster starts with one flowing page.
  - Default type is slide, with defaults 16:9 for slides, A4 for articles and A0 for posters. Write the explicit source type for articles, posters and paper-sized slides. Accept the `--kind` input alias and write `type:`. Reject invalid type or size and an existing file with 2 and `exists` where applicable.
  - Acceptance and test: The created source opens in the app and passes check.
- **CLI-003 (agreed)** `koma lint <file> [--json]` reports source findings without writing. Include code, location, detail and severity. Findings above note exit 1. Use the digest for `theme freeze --if-digest`.
  - Read a permitted local `theme.koma` or named bundled theme without a browser to resolve layouts, slots and tags. If unavailable, use unresolved-layout or tag diagnostics such as `theme-layout-unchecked` and `theme-tag-unchecked`.
  - Report each rule the local theme's CSS leaves out as `theme-css`, where it is written (THM-005).
  - Test: Valid and damaged inputs, JSON and theme resolution.
- **CLI-004 (agreed)** `koma format <file> [--write]` applies the canonical formatter (LANG-019). Without `--write`, report required formatting and exit 1 without writing. JSON is `{ file, digest, changed, findings }`, with findings for preserved ranges that were not safely formatted.
  - `koma import <file.md> [-o <new.koma|new.komadoc>] [--from gfm|commonmark|pandoc] [--json]` explicitly imports external Markdown through the shared import layer (IO-010), the same path as Open in KomaDocs, after the slide tools' importers have declined it (CLI-019); the input is never changed (IO-011), and warnings go to stderr (IO-012). Without `--from`, read the flavour from the file: Pandoc for an attribute span such as `[text]{.underline}`, GFM for a table, strikethrough or task list, otherwise CommonMark. Convert underscore emphasis to stars and Pandoc's underline span to `__text__`. Preserve inline code, fences and link destinations. Without `-o`, print the source. JSON is `{ file, from, out }` or `{ file, from, source }`.
  - Keep unfinished and unknown source and report affected lines. A write rechecks the baseline immediately before replacement. A concurrent change after that check remains possible. Preserve LF, CRLF or CR and the UTF-8 BOM (FMT-001).
  - Acceptance and test: Formatting is idempotent and matches Tidy Source.
- **CLI-017 (agreed)** `koma import <file.pptx|file.odp> [-o <new.koma|new.komadoc>] [--json]` imports a PowerPoint (IO-013) or OpenDocument presentation (IO-014) through the same registry as Markdown (CLI-004) and Open. The importer is chosen by the name and confirmed by the file's contents; a damaged, encrypted or unsafe file exits 2 with `io` and writes nothing (IO-015).
  - The ending of `-o` chooses the output: `.koma` writes the source, `.komadoc` a package holding the source, the pictures under `assets/` and the theme as `koma pack` does (KDOC-011). An existing output is never replaced. Without `-o` the source is printed.
  - A deck whose pictures the import carries needs `-o <new.komadoc>`: `.koma` or no `-o` exits 2 with `usage` and writes nothing, so no picture is dropped silently. Markdown may also be written as a `.komadoc`.
  - Warnings go to stderr, one line each with the page they concern (IO-012). JSON is `{ file, out }` or `{ file, source }`.
  - Test: Unit coverage imports fictional PowerPoint and OpenDocument files to `.koma` and `.komadoc`, checks the package with `koma check`, the refusal without a package, an existing output, and damaged and encrypted inputs.
- **CLI-019 (agreed)** `koma import <file.md|file.qmd> [--from marp|slidev|quarto|markdown|gfm|commonmark|pandoc]` reads Marp, Slidev and Quarto slides as well as plain Markdown (IO-016). Without `--from`, the file decides: a slide tool's importer when it detects the file, otherwise plain Markdown and its flavour (CLI-004). `--from marp`, `slidev` or `quarto` reads the file as that tool's slides, `--from markdown` as plain Markdown with the flavour read from the file, and a flavour as plain Markdown in it. An importer that does not read the file's extension, or a name that is neither, exits 2. JSON `from` names the slide tool or the flavour.
  - Test: Unit coverage runs `koma import` and then `koma check` in process on each fictional fixture, explicit and detected `--from`, `.qmd`, and the refusals.
- **CLI-020 (agreed)** `koma import <file.tex|file.html|file.htm|file.pdf> [-o <new.koma|new.komadoc>] [--from beamer|reveal|remark|pdf] [--json]` reads LaTeX Beamer (IO-017), Reveal.js and remark.js pages (IO-018) and PDF (IO-019) through the same registry (IO-010). Without `--from`, the file decides: remark for a page with its script and `<textarea id="source">`, Reveal.js for a page naming `reveal`, Beamer for `\documentclass{beamer}`, PDF for its `%PDF-` header. A `.tex` or `.html` file no importer detects exits 2 with `io`. Each reader loads only when such a file is read. A PDF carries itself as an asset, so it follows the rule for a presentation's pictures (CLI-017): `-o <new.komadoc>` writes a package holding it, and `.koma` or no `-o` exits 2 with `usage` and writes nothing. JSON `from` names the importer.
  - Test: Unit coverage runs `koma import` and then `koma check` in process on fictional Beamer, Reveal.js and remark files in English and Japanese, detected and explicit `--from`, a `.tex` that is not Beamer, and a PDF written as a `.komadoc` that carries it, and refused without one.
- **CLI-010 (agreed)** `koma check <file> [--write [--unsafe]] [--layout] [--json]` combines lint and formatting.
  - A noncanonical source emits `not-formatted`. With a layout renderer, report active CSS motion on stepped elements. If that check is unavailable, continue source verification and explain on stderr.
  - Safe fixes preserve rendered result and semantics, including heading levels, whether source is prose or an element, notes and settings. Other fixes can change meaning even if appearance is the same. See [Diagnostics](language-semantics.md) for the classification.
  - `--write` applies safe fixes and formatting. Report the remaining findings and count of retained unsafe fixes, with instructions to use `--write --unsafe` or review individually in the app. JSON includes `previous`, `changed`, the resulting `digest`, and `unsafeLeft` when applicable. `--unsafe` requires `--write` or exits 2. Apply only one of overlapping fixes. Reject a mismatched digest with 1 before writing.
  - `--layout` adds rendered checks (CLI-008) and permits `--browser <path>` (CLI-012). A declared CSS file is read from the permitted document root under LANG-002, or reported as `css-file-unavailable`. Conversion and packaging use the same path rules.
  - Exit 1 for a remaining finding above note.
  - Test: No default writes, safe and unsafe handling, option errors, updated findings and classification completeness.
- **CLI-018 (agreed)** `koma lsp [--stdio]` is a Language Server over standard input and output for editors other than the VS Code extension, such as Zed, Neovim, Helix and Cursor. It takes no file: it serves the text the editor sends, reads a local theme and `css:` files beside a `file:` document as `koma lint` does, and writes nothing.
  - It speaks the base protocol with `Content-Length` framing: `initialize`, `shutdown` and `exit` (0 after `shutdown`, otherwise 1, also when input ends), and full text synchronisation. Positions are UTF-16, the encoding every client supports: Japanese text and characters outside the Basic Multilingual Plane count as editors count them, and CRLF, CR and a byte order mark keep the editor's own lines and characters.
  - Diagnostics are `koma lint`'s findings (CLI-003) with their code and advice. Formatting returns non-overlapping edits that give `koma format --write`'s text (LANG-019). The outline lists the settings, each page with its title and layout, the elements by tag and the headings. Completion offers tag names after `[` (built-in and the theme's), setting keys in a settings block, and the values of `layout` and `theme`. Hover shows the findings, what a tag is with its written attributes, and a page boundary's page number and layout.
  - `--stdio` is accepted and changes nothing, since clients add it. A request before `initialize` is refused with -32002 and an unknown method with -32601.
  - Test: A framed round trip in process with English and Japanese documents (diagnostics, formatting, outline, completion, hover, UTF-16 positions, CRLF and byte order mark), and the packed command over stdio (`koma:pack-check`).
- **CLI-011 (agreed)** `koma parse <file> [--json]` shows the unist Koma AST without writing. The default is readable monochrome output, which is for people and not promised. JSON is `{ file, digest, astVersion, tree }`: `astVersion` is the AST version (KAST-004), and `tree` holds the promised fields of KAST-001 alone, without the internal `data`.
  - Breaking change before 0.1.0: the earlier `experimental: true` and each node's `data` are no longer printed.
  - Test: Verify structure, positions, the version, the absence of `data` and of color escape codes.
- **CLI-021 (agreed)** `@komalang/koma` carries JSON Schemas (draft 2020-12) in `schemas/`, and komalang.org serves the same files at the address each `$id` names, `https://komalang.org/schemas/<name>.schema.json`, so editors and other tools can complete and validate what Koma writes and reads.
  - `koma-parse-v<n>.schema.json` describes the `koma parse --json` output of AST version `n` (CLI-011, KAST-004): the node types and fields of KAST-001, every node closed. A published version's schema never changes and stays served beside later ones.
  - `koma-theme.schema.json` describes a folder theme's `theme.json` (THM-002, THM-008). A description fits it exactly when reading the theme reports nothing about the description.
  - `komadoc-info.schema.json` describes a `.komadoc` package's `info.json`, and allows other applications' fields. The reader, not the schema, checks the size limit and refuses duplicate keys.
  - Test: Unit tests validate `koma parse --json` for every repository deck and for unfinished source, real package metadata, and theme descriptions, and check that each schema and its reader accept and refuse the same examples. Script tests check that the package carries the schemas and that the site serves and links them.

## Rendering and packaging

- **CLI-007 (agreed)** `koma export <file> -o <output> [--to html|pdf|pptx|png] [--handout slides|notes|2|4] [--include-skipped] [--steps] [--pages 1,3-4] [--browser <path>] [--force] [--json]` uses the app's export logic (EXP-001, EXP-002, EXP-004).
  - Infer HTML, PDF or PPTX from the extension. An explicit `--to` must agree, or exit 2. PNG requires an explicit format and a directory. Page selection applies only to PNG.
  - `--handout`, `--include-skipped` and `--steps` apply only to PDF; with another format they exit 2. `--steps` prints a page per build stage, as Include Build Steps does (EXP-001).
  - Open `.koma` or `.komadoc`. A package's renderer uses only its owned assets and theme.
- **CLI-006 (agreed)** `koma export <file> --to png [--pages 1,3-4] -o <directory>` writes one PNG per page, with the source stem and an index padded to the total page count's digit width. An invalid requested page exits 2 before output.
- Shared conversion rules for CLI-006 and CLI-007:
  - Keep input untouched. Refuse the same input and output or an existing destination without `--force`, with exit 2. Commit new files exclusively even if another process creates one after preflight. Fail where exclusive creation cannot be provided. A later PNG failure leaves completed files.
  - Resolve assets relative to the input and select only needed ones. Use the dedicated headless export entry point and the shared exporter. Block external requests and wait for fonts, images, math and diagrams.
  - For a missing or unsupported dependency, report the page and target and exit 1. Refuse approximated layouts or unsupported target features as `incomplete` and identify another supported format when possible. Use `internal` only for unexpected failures.
  - Compare the application and CLI build commits for `export`, `check --layout` and `theme freeze`. If both are known and differ, warn on stderr with both commits and `npm run build` advice. Keep the result and exit code.
  - Shared output omits private editing source such as code `data-source` from distributable files without modifying original SVG assets.
  - Acceptance and test: Match the app's page count and text. Standalone HTML opens after moving folders. Check formats, overwrite, exit codes, build stamps and real HTML, PDF, PowerPoint, PNG and freeze flows.
- **CLI-012 (agreed)** Use installed Chrome, Chromium or Edge. Resolve `--browser <path>`, then `KOMA_CHROMIUM_EXECUTABLE_PATH`, then platform locations. A missing explicit path fails without fallback. If no browser is available, explain the remedy and exit 2 with `no-browser` without output.
  - Test: Search order, platform locations and rejected path.
- **CLI-013 (agreed)** `SHIPPED_THEMES` in `packages/koma/src/core/model/themes/theme.ts` is authoritative for names bundled by `koma` and offered by `koma theme copy`. KomaDocs can include additional names. A bundled theme must render using the packaged sans and mono roles and generic families (THM-013).
  - `koma theme copy <name|theme.koma> -o <new-folder> [--json]` writes an editable local copy without changing a document. `koma theme freeze <file.koma> [--if-digest <hash>] [--json]` copies the document's validated theme beside it and pins `theme:` to it; a changed file is refused with `digest-mismatch`. `koma theme --help` shows both.
  - Export, layout inspection and freeze reject an unavailable named theme with `no-theme` and exit 2. Offer a portable local theme (for example `koma theme copy <theme.koma> -o themes/<name>`) or a package with the theme embedded.
  - Test: Theme list, font scope, unknown names and rendering with a packaged bundled theme.
- **CLI-016 (agreed)** Build to `dist.next/` and replace `dist/` only after completion. Keep one `dist.prev/` locally. Each build embeds `id`, `commit`, `builtAt` and `display` and writes them to `build-info.json` after a complete build. Build IDs differ even for the same commit.
  - `komadocs serve` reports a ready stamp at `/.koma-local/version` through CLI-009 and serves missing old chunks from `dist.prev/`. Do not report partial builds or fetch remotely.
  - `--update auto|ask` defaults to auto and keeps the `open` alias. Use IO-006 for safe switching and state restoration.
  - Test: Atomic build swap, absent stamp, previous chunks, flag handling and IO-006 E2E.
- **CLI-015 (agreed)** Layout inspection and conversion report nonfatal `font-unavailable` for missing named fonts (THM-013). Use locally available fonts for roles not bundled by the language CLI.
- **CLI-014 (agreed)** `koma pack <file> -o <output.komadoc> [--cover [--browser <path>]] [--force] [--json]` creates a portable sharing copy without rendering.
  - A package packed again keeps its valid cover. `--cover` draws the first page as a new cover with a browser, and packs without one when it cannot (KDOC-013).
  - Collect authorized referenced resources, including `css:` files and their image URLs. Move references into `assets/` in the copied source and stylesheets. Pin the active theme including an official theme (KDOC-011). Refuse unsupported font declarations with a reason.
  - Keep inline tables, captions and notes as source. Identify the exact unavailable path or referring element and line for empty or unsupported references.
  - From an existing package use owned resources and omit private metadata, source URL and unreferenced assets under the sharing rules. Require a separate `.komadoc` destination. Preserve existing output on failure and check the original digest before writing.
  - Test: Unit and E2E checks explicit portable assets, failures and round trips.
- **CLI-008 (agreed)** `koma check --layout` uses the rendered view to report overflowing text and unreadable images by page and target.
  - Test: Exercise the real CLI rendering entry point.

## End-to-end example

Create a document with `new`, write content, then run `lint`, `format`, `check --write`, `export` and `pack`. Reopen the same source in the app and continue editing. Compare untouched comments, unknown source and placement.
