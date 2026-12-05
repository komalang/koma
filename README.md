# @komalang/koma

**Koma** is a plain-text language for slides, articles and posters, with deterministic layout, math, charts, themes and clean Git diffs. This package is the language and the `koma` command: it checks, formats, packs and exports Koma documents. See [komalang.org](https://komalang.org).

For visual editing and presenting, use [KomaDocs](https://komadocs.com/), the companion app for the web and macOS.

[Japanese translation](README.ja.md)

## Install

Requires Node.js 24 or later.

```sh
npm i -g @komalang/koma
koma new talk.koma
koma check talk.koma
```

Or try it without installing: `npx @komalang/koma check talk.koma`.

Drawing (`export`, `check --layout`) uses Google Chrome, Chromium or Microsoft Edge already installed on the computer; the package downloads no browser. Name one with `--browser <path>` or `KOMA_CHROMIUM_EXECUTABLE_PATH`.

## Commands

| Command | Purpose |
| --- | --- |
| `koma new <file>` | Write a new document |
| `koma import <file.md\|file.qmd\|file.tex\|file.html\|file.pptx\|file.odp\|file.pdf>` | Convert Markdown, Marp, Slidev, Quarto, LaTeX Beamer, Reveal.js or remark slides, PowerPoint, OpenDocument or PDF presentations to Koma source; `-o <new.komadoc>` keeps their pictures |
| `koma check <file>` | Lint and check formatting together; `--write` applies safe fixes |
| `koma lint <file>` | Report problems |
| `koma format <file>` | Check the standard form; `--write` updates the file |
| `koma parse <file>` | Print the Koma AST; `--json` for programs, with its AST version |
| `koma export <file> -o <out>` | Write HTML, PDF, PowerPoint or per-page PNG |
| `koma pack <file> -o <out.komadoc>` | Collect the document, its local files and its theme into one `.komadoc` |
| `koma theme copy` / `koma theme freeze` | Make an editable theme copy, or pin a validated one beside the document |
| `koma mcp <file>…` | Serve the named files to an MCP client over stdio |
| `koma lsp` | Serve problems, formatting, outline, completion and hover to an editor over stdio (Language Server) |

For language models, `llms.txt` (a summary) and `llms-full.txt` (the writing reference, with checked examples) sit at the package's root; [komalang.org/llms.txt](https://komalang.org/llms.txt) publishes them too.

JSON Schemas for `koma parse --json`, a theme's `theme.json` and a `.komadoc` package's `info.json` sit in `schemas/` and at `https://komalang.org/schemas/<name>.schema.json`, for editors to complete and check them. The tree's schema carries its AST version in its name, `koma-parse-v1.schema.json`; a later version of the tree gets a new file and the old one stays.

Run `koma --help` for every option. Exit codes: 0 done, 1 a condition not met, 2 usage or I/O error.

## Library

```ts
import { AST_VERSION, format, lint, parse, type Root } from '@komalang/koma'

const tree: Root = parse(source) // the Koma AST, a unist tree with source positions
const findings = lint(source)    // every problem the linter finds
const tidy = format(source)      // the standard form
```

The types come with the package (`index.d.ts`). `AST_VERSION` is the version of the tree's shape that `parse` builds.

## Licences

Koma is licensed under the Apache License 2.0 (`LICENSE`). Third-party notices are in `dist/notices.txt`.

## Development

Use the Node.js version in `.nvmrc`. From the repository root:

```sh
npm ci
npm test
npm run koma:typecheck    # Standalone TypeScript check of the public side
npm run koma:build        # The CLI and library (dist-cli/) and the export page (dist/)
npm run koma:pack-check   # Pack, check the contents, install outside the repository and run each command
```

The package has no runtime or type dependency on the KomaDocs app. The pack check installs the tarball outside the checkout and tests the installed library and CLI.
