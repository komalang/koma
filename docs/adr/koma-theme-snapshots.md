# Theme portability and snapshots

Status. Implemented for the Web editor and CLI. Freezing is explicit. Opening a document preserves its theme reference.

A theme supplies appearance and layouts. Document content and placement remain in the document's source. A document created from a starter is independent of the starter.

## Freeze a theme

With a saved document and its local theme folder open in the Web editor, choose Keep Theme in Document. The CLI command is `koma theme freeze path/to/deck.koma`. From a checkout, run `npm run koma -- theme freeze path/to/deck.koma`. Collect the theme document and required CSS and sample assets, copy their original bytes, and update `theme:` only after validation. Ordinary open and save do not freeze a theme. VS Code Extension Host interaction remains outside this acceptance.

Place the snapshot at `themes/koma-snapshot-<SHA-256>/theme.koma`. The hash includes a versioned domain separator, relative paths and source bytes, independent of directory enumeration. Refuse colliding paths, external assets, missing files, size and count limit violations, and invalid references. Keep the document's own images separately from the theme.

Reread and verify the snapshot. Reuse only an exact existing snapshot, and preserve disagreeing files. Leave the reference untouched after document changes or storage conflicts. On failure, keep partial files and report the reason. Browser File System Access does not provide complete exclusive creation. Compare before and after copying and reject observed conflicts. Refuse the operation before creating files if the original assets plus the snapshot would make exhaustive folder reread unverifiable under image, font or text discovery limits.

Updating the reference in the editor is one Undo/Redo step and leaves the snapshot on disk. CLI writes check the source digest before updating and can take `--if-digest` from the caller. Revalidate snapshot bytes on reopen, packaging and applicable CLI output. Keep other source and resources unchanged.

In a `komadocs serve` session, run the CLI freeze and reopen. The app does not search ungranted folders. When first saving a new document with a local theme, choose the parent containing that theme and its assets. Validate, copy into the new document folder, then reread before linking the save. An imported theme copy keeps the source files and does not automatically pin the version. If the selected folder excludes the theme or assets are missing, report the issue and keep the document unsaved. Draft recovery can retain verified snapshot assets owned by a package together with its source, images and CSV data.

Freezing reproduces the theme and asset bytes. Pixel equivalence across browsers, operating systems or missing fonts, PDF tagging and PowerPoint accessibility each require separate acceptance.

## Apply an official theme

Use the bundled `theme.koma` by name. Applying a theme inserts neither CSS nor a snapshot into the document. Preserve source content, explicit coordinates and unknown settings. The active app version supplies the named theme's appearance. Use explicit freezing for a custom theme that needs pinned bytes.

## Duplicate an editable theme

`koma theme copy default -o ./themes/my-theme` creates an editable copy of a bundled theme (CLI-013). `koma theme copy ./source/theme.koma -o ./themes/my-theme` copies a local theme and required images. Open the resulting `theme.koma` normally, or serve it with `komadocs serve`. The copy uses CLI code without starting the app or a browser.

Preserve original references, overrides, byte format and relative paths, including same-named images in different directories. Parse with LF normalization and copy original UTF-8 bytes. Use the shared theme, font, path and size checks. Refuse missing assets, external URLs and unverified fonts before writing. Copy an authored `theme.koma`.

Require an existing parent and a new child folder. Create each file exclusively, reread its bytes, and leave partial output available if a write fails. Report its location. A concurrent directory replacement by a non-cooperating writer remains outside the guarantee.

In the Web app, Duplicate Theme… in the main menu or command palette chooses a parent and creates a new child. Preserve the current document, theme reference, selection and history. Open the copy explicitly when ready to edit it. Duplicating the currently edited theme uses its live unsaved source and retained resources. Duplicating a document's theme uses the approved theme bytes and resources used for rendering, without searching for unapproved disk content. Refuse inconsistencies. Duplication neither saves the original nor alters ordinary autosave.

Capture document, theme, file ownership, resources and revision. Recheck them after asynchronous boundaries and before writes or completion. MainDocument changes invalidate old requests even when Undo restores identical text. Cancellation leaves the document unchanged. Reject source that cannot round-trip in UTF-8, oversized themes or missing assets.

The CLI and Web app share the collection, font and copy-plan logic. They use different storage writes. The Web folder creator accepts exact source bytes when they match parsed text and format, preserving BOM and mixed line endings. In addition to checking each file, reopen through the usual folder loader and verify the theme and resources before reporting success. Browser creation and normal save-provider limitations still apply.

The action uses the existing menu and palette and prevents duplicate starts while running. Notices report the destination or failure. It provides no separate settings or management interface. Restricted local sessions have no duplicate action. Native picker, IME, both appearances, fidelity and independent acceptance have separate coverage.

## Editable themes inside packages

An open `.komadoc` stores an editable duplicate at `assets/themes/<name>/theme.koma` because it has no adjacent folder. Validate that the resources used by the authored theme exactly match the bundled files. Reserved names distinguish editable themes and pinned snapshots. Select the authored version with `theme:` in one undoable change. Persist through the existing explicit package save.

Open theme source in its own editor while retaining the document, its unsaved text, caret, history and draft. The canvas and inspector still edit the document. Recompute the resource set on changes. A complete theme updates the package draft and previews on the document. Incomplete text does not enter the package or allow returning to the document. This keeps invalid source out of storage, with the trade-off that unapplied theme source is outside draft recovery.

`package-theme-source.test.ts`, `theme-editable-package.test.ts`, and `tests/e2e/komadoc-edit-theme.spec.ts` cover the workflow. Native file selection, real IME and detailed light/dark and narrow-screen acceptance remain separate.

## Default theme and starting documents

The official themes are Default, Talk and Report (THM-001). The Default theme uses the existing loader, layout and renderer. It declares Noto Sans CJK JP, `mathFont: newcm` and six layouts. It needs no new renderer, font binary or save path. Use the common official-name test when packaging and reopening.

The Paper Overview starter uses `examples/starters/paper-overview{,.ja}.koma` with a small SVG and CSV. Open owned copies from the existing start chooser. A blank Default document has two pages and Paper Overview has seven. Applying or switching a theme preserves page count and content.

`paper-template.test.ts`, `plain-start.test.ts` and `plain-render.test.ts` cover source, formatting, theme Undo/Redo, package and file loading, assets, chooser integration and font propagation into rendering and export. Print preparation is mocked in that coverage. Actual GUI, IME, Office, both appearances and PDF fidelity have separate acceptance. See [text typefaces](text-fonts.md) for standalone HTML and font family identity.

The isolated ThemePreview frame inherits only the parent host's font resource root. Chooser tests with the API substituted cover that connection. The frame keeps its existing CSP and sandbox. Native visual checks and font loading remain separate.
