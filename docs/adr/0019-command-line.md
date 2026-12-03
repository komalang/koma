# ADR-0019: Command line

Status. Accepted. See the [command specification](../spec/cli.md) and `koma --help` for the command surface. This decision covers the language CLI and its rendering boundary.

## Context

The CLI shares the language core with the editor and the renderer with the app. It checks, formats, imports, packages and exports documents. `komadocs` is the app's own command line: `komadocs serve` hosts the local editor session and `komadocs mcp` bridges MCP clients to the macOS app.

The command surface follows Biome's separation of `lint`, `format` and `check`. `--write` is explicit, as in Prettier. Marp and Slidev use browsers for export. References include the [Marp CLI](https://github.com/marp-team/marp-cli), [Slidev export](https://sli.dev/guide/exporting) and [Prettier CLI](https://prettier.io/docs/cli).

## Decision

1. Use `koma` with eleven one-word commands, without hyphens: `new`, `import`, `export`, `pack`, `check`, `lint`, `format`, `parse`, `theme` with the actions `copy` and `freeze`, `mcp` over named files, and `lsp`, a Language Server for editors over the language core (CLI-018). Anything that knows the KomaDocs app (its bundle identifier, its socket, ChatGPT sign-in) runs under `komadocs` (ADR language-boundary).
2. Reuse language-core parsing and formatting (LANG-019). `new`, `import`, `lint`, `format`, `parse` and `check` without layout need neither the built app nor a browser. Keep command entry points and file I/O outside the core.
3. Write explicitly. `format` and `check` write with `--write`. `new` requires a new path. Conversion preserves the input and requires permission to replace existing output.
4. For conversion and layout diagnostics, open the built app's dedicated HTML entry in headless Chromium via Playwright. Call the shared export functions directly. The canvas and HTML, PDF and PowerPoint share the renderer (ADR-0006, ADR-0016). Block network requests, wait for rendering, report missing assets, and resolve relative paths from the input.
5. Keep original source out of shareable output by default, including code `data-source` and PowerPoint image alt text. Use explicit source inclusion where supported. Verify this at the output boundary.
6. Attribute edits are not a command (CLI-005 is retired). The Properties panel and MCP `setAttributes` use the language core's tag writer (LANG-014, `setAttrs`). Commands that rewrite a file in place, such as `theme freeze`, take `--if-digest`, reread the version just before replacing the file from a sibling temporary file, and leave concurrent writers to be serialized by their callers.
7. Exit 0 for success, 1 for unmet conditions such as findings, formatting required, digest mismatch or no target, and 2 for usage, I/O and internal failures. With `--json`, stdout is one object with command-specific fields, including `file`, `digest`, `findings` and failure `reason` where applicable. The full SHA-256 digest of the original bytes acts as an opaque version. Progress and warnings go to stderr.
8. Build the Node entry with Vite as `dist-cli/koma.mjs` and run it from the checkout via `npm run koma -- …` or `node dist-cli/koma.mjs …`. Parse arguments with Node's `util.parseArgs`. Use the locally installed CLI in guides and demos, since [npm exec can fetch missing packages](https://docs.npmjs.com/cli/v11/commands/npm-exec/). Rendering uses the existing Playwright development dependency and Chromium. Publication requires explicit approval under the distribution policy.

## Output completion and staging cleanup

After output is committed and verified by required readback, a failed cleanup of a staging file is reported as `output-cleanup` on stderr. The warning says the output exists, identifies the unverified staging path and explains that repeating the write is unnecessary. Keep successful JSON and exit code 0. For multiple PNGs, apply this rule per file and continue to the next file after a warning.

Keep write failure, exclusive-create conflict, or output identity or byte verification failure as the original failure, even if cleanup also fails. A later page conflict fails the command while preserving completed pages and the other writer's output.

Cleanup uses the existing inode and symlink checks and one removal attempt. Another writer could replace a staging path between `lstat` and `unlink`. Staging assumes external writers leave randomly named staging paths alone. An ordinary overwrite also has a separate final check and rename. It provides neither atomic compare-and-swap nor a general concurrent-writer guarantee.

## Alternatives

| Rendering approach | Fidelity and output | Cost |
| --- | --- | --- |
| Headless app with shared export | Matches the app, retains vector and searchable text where supported, and uses the existing PowerPoint export | Browser startup with the same Playwright stack as E2E |
| Node-only renderer | Requires separate text metrics, math and figure rendering | Faster startup at the cost of another renderer and dependencies |
| Screenshots | Matches appearance as pixels | Browser startup, with no searchable text |

Bundling TypeScript with Vite retains extensionless imports without adding a runtime dependency. Running TypeScript by stripping types would require import changes. Adding a runner such as tsx would add a dependency.

Revisit the browser dependency if conversion needs to work without Playwright in a distribution or desktop installation.

## Explicit Chromium path

Apply `KOMA_CHROMIUM_EXECUTABLE_PATH` through the public launch API's `executablePath` when the variable is set. Preserve normal Playwright behavior otherwise. File-specific launch options inherit the shared configuration. The override does not install a browser or change permissions or networking. The choice of dependency packaging for a published CLI is separate.
