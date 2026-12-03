# Koma document packages

Status. Adopted. See the [.komadoc specification](../spec/komadoc.md) for the current format and requirements.

## Format

Use `.koma` for readable source and `.komadoc` for a KomaDoc package of source and assets. The app is KomaDocs. The package derives from [TextPack in TextBundle v2](https://textbundle.org/spec/). A ZIP holds one `.textbundle` directory with `info.json`, `text.koma` and `assets/`. Native registration and application interoperability require separate verification. TextPack support alone does not imply Koma-language editing or round-trip support.

## Opening and saving

Check structure, source identifier and version before opening. Reject escaping paths, links, duplicate or colliding names, corrupt data and excessive decompression. Preserve current edits on failure. Saving, recovery and external-change handling protect the original package within the storage provider's documented concurrency guarantees.

Verify pinned themes inside `assets/themes/` against their original snapshot digest. Rewrite only required reference ranges in the packaged copy. Preserve original source and assets. Reject unavailable or unsafe resources and avoid implicit network fetches. A share copy contains all referenced assets, including the complete pinned theme. Tell users that it includes source and speaker notes. Generate clean metadata without the original application's metadata or origin URL, and omit unreferenced assets. Ordinary resaves retain unknown metadata and unreferenced assets.

Preserve validated package metadata through draft recovery using the same validation and cloning paths as the package reader. Keep invalid stored metadata available through raw recovery rather than adopting it in the editor. Preserve dynamic getters in the document-switch guard so a change between autosaved text and explicitly saved packages updates the save actions.

`saveKomaDoc` validates the copy's source migration and the writer validates the output. The checks also prevent saving a copy that requires migration over an existing package.

## Packaging through the CLI

`koma pack source.koma -o copy.komadoc` collects referenced images, CSV and TSV data, document stylesheets, and the active theme. Built-in themes and local `theme.koma` themes are pinned using the shared package writer. Current Koma theme and resource validation does not require a browser or server for this operation.

Share resource discovery and portable path checks across CLI and app. Read from the document root without following symbolic links. Reject missing, external, escaping and colliding paths and unverified fonts, and enforce the existing text, individual asset and cumulative limits. Reread source and assets and compare the captured versions before writing. Preserve the original and require a separate `.komadoc` output. Replacing an existing output requires `--force`. Failed dependency validation reports `incomplete` before writing. New outputs use exclusive creation. A final check followed by overwrite does not guarantee atomic compare-and-swap against non-cooperating writers.

`koma pack source.komadoc -o copy.komadoc` connects the existing ZIP reader and `shareKomaDoc`. Confirm the whole archive's version before committing output. Work in memory with the reader's validated bytes and text format. Use owned assets, with no discovery of adjacent files. Reject output aliases of the original package, including paths reaching the same inode. Reject mixed line endings when the existing text representation cannot regenerate them losslessly. Preserve usual `format --write` and app resave semantics. A share copy strips the original application's metadata, origin URL and unused assets but retains all pinned theme assets.

Tests use real Node file I/O and controlled failures. Round trips cover BOM and CRLF, same-named assets in different folders, CSV and TSV, pinned theme bytes and unchanged originals. Failure coverage includes corrupt or missing assets, source changes, aliases, concurrent output creation and preserving existing output.

## Local CSS background images

The collector and renderer share validation for direct `url(...)` in `background` and `background-image` referring to document-relative PNG or SVG. Parse quoting and escapes and rewrite only URL tokens to safe `assets/` paths. Preserve original source and assets and distinguish same-named files in different folders.

Refuse external URLs, data URLs in the portable background-image path, fonts, traversal, query or fragment, incomplete values, variable URLs and unsupported constructs such as `image-set`. Keep CSS intact on refusal. CSS backgrounds cannot be combined with isolated keyframes sheets that lack document asset ownership. Report that boundary without claiming general animation support.

On reopen, resolve backgrounds through the owned image map. The trusted CLI document mount can provide its base path. A missing entry in a local-only map cannot fall back to the base. Canvas, Presenter and native rendering receive the same asset context. HTML embeds scoped stylesheet resources and withholds the export on failure or cancellation. PDF waits for decoding and reports errors. PPTX refuses the unsupported background representation explicitly.

Tests cover CLI package round trips, folder ownership and invalidation, HTML embedding from owned resources, PDF wait and failure, and PPTX refusal. They preserve UTF-16 source positions, BOM and CRLF, quoting and escapes, original bytes and existing outputs. This coverage uses Node file I/O, jsdom and app APIs.

## Font admission

Inspect immutable input to package generation. Parse CSS `@font-face`, `src` and resource URLs as syntax, handling case, escaping, quoting and whitespace. Treat every `@font-face src` as a font reference regardless of media type, including unresolved variables and `local()`. Refuse embedded font data and ambiguous non-image URLs. Ordinary recognized inline images outside the portable background-image path, default font family names, comments and display strings are not font declarations.

Check collected theme CSS, document CSS and recognizable font files in `writeKomaDoc` and source replacements in `replaceKomaDocSource`. The rules apply to sharing, resaving, pinned themes and validated resource sets. Opening and local display keep their existing behavior.

A license label or standalone license file does not establish which asset bytes and notice terms it covers. Package output currently refuses custom fonts. Supporting them would require tying permission and notices to the exact assets on every output path. The rule covers CSS font references and recognized font files at package generation. It does not establish rights for fonts embedded inside other assets or for all rendering outputs.

Tests use inert synthetic font payloads across app sharing, resaving, verified snapshots and source replacement. CLI tests reject font and application MIME aliases even with an existing output and explicit overwrite, and preserve original and existing bytes. Ordinary accepted CSS and image cases still succeed.

## VS Code and interoperability

VS Code opens package source and a read-only preview (VSC-003). Use KomaDocs to edit (VSC-012). Browser tests with fictional files cover open, explicit save, reopen, external conflict and resource inclusion. ZIP tools verify the archive and read packages created externally. A separate VS Code Extension Host check exercised underlying output protection and external changes. Native pickers, TextPack interoperability, UTI registration and cross-platform filename-collision behavior require separate acceptance.
