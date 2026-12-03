# Bundled text faces and output readiness

Accepted (THM-001, THM-015). Theme tuning and visual acceptance are separate.

## Font assets

Use pinned Japanese faces from [Noto CJK](https://github.com/notofonts/noto-cjk). These are Noto CJK JP, with their original family and name records.

| Role | Family and version | Weights | WOFF2 bytes |
| --- | --- | --- | --- |
| Default text | Noto Sans CJK JP 2.004 | 400, 500, 700 | 14,868,596 |
| Explicit serif | Noto Serif CJK JP 2.003 | 400, 700 | 14,183,920 |
| Code | Noto Sans Mono CJK JP 2.004 | 400, 700 | 9,917,900 |

The seven subsets total 38,970,416 bytes (37.17 MiB). The source OTFs total 133,593,472 bytes. Each subset keeps 12,337 cmap code points formed by intersecting JIS X 0213 representable in `shift_jis_2004` and the U+0020–2FFF and U+FF00–FFEF ranges with the original cmap. Fallback handles additional characters. Preserve source. Validate advance widths, name data, representative outlines, and Mono Latin and CJK widths.

Use sans by default. The existing `font-family` field selects sans, serif, or code without a new storage key. A theme default clears the declaration. Preserve explicit stacks and variables as current values. The math role is independent. CSS matches or synthesises missing weights and italics. Medium covers 500 through 600. Serif and Mono 600 fall to 700. Share role matching through `TEXT_FONT_WEIGHTS` and `drawnTextFontWeight` in `core/model/text-font-roles.ts` across rendering, output, Properties, and `font-weight-unavailable`. Preserve authored weights. Variable fonts are outside the bundled set.

The [manifest](../../public/fonts/cjk/manifest.json) records source URLs, pinned commits, source and output SHA-256, versions, sizes and fsType. A normal build needs no downloads or Python. Regenerate only with matching OTFs supplied to `prepare-text-fonts.py` and FontTools 4.60.1 and Brotli 1.2.0. The original six used Python 3.14.3. Adding Medium under 3.13.2 reproduced the original binaries.

## Loading and output

- Share one `@font-face` per face and local URLs. Use `font-display: swap`, then remeasure when ready. Math fallbacks do not drive text-font demand. Ready math carries its own paths and em metrics. Cache at most seven face promises per document. Parse and normalise family names without treating aliases or quoted commas as equal.
- A failure or 15-second timeout falls back. Reload is the recovery action. Check the build marker once and offer an update if the old build has been replaced (IO-006). Delayed callbacks must match the current view revision and lifetime. Use existing notifications and presenter status.
- The app entry declares `unicode-range` slices using `scripts/text-font-slices-plugin.ts` and the embed font assets. Mark the sliced entry with `data-koma-text-fonts` to prevent duplicate declarations. Load through `FontFaceSet.load` using visible characters and `A`. Preload the initial Latin subsets for sans 400 and 700 and mono 400. Whole faces remain for development, CLI export and embedded HTML. Slice ordering is fixed by `scripts/cjk-common.txt`.
- PDF, PowerPoint measurement and CLI preflight check that the demanded known family and weight load a face before measuring. `document.fonts.ready` alone cannot distinguish failure. Custom faces and complete glyph coverage need separate checks.
- Standalone HTML captures DOM, CSS, and face selection before waiting and embeds only relevant validated known faces, including fallback candidates. Validate bounded streamed bytes, WOFF2/CFF header, length, and SHA-256 rather than accepting HTTP status or MIME alone. Missing, truncated, oversized, changed, or unverified files stop export with a reason. Use the supplied AbortSignal for fetch and streaming. Cancel and release a stream without waiting indefinitely for a lower-layer cancellation. Return no partial assets and keep other exports and shared face waits independent.
- The native host supplies a local resource root. Keep fonts as separate files within the permitted `font-src` policy and retain `connect-src 'none'`.
- Editable PowerPoint writes face names. Use the source family name for Medium without adding bold, and Bold for serif or mono 600. The export does not embed browser WOFF2. Office install, fallback and visual fidelity are separate checks.

## Licence and verification

The source files record Adobe copyright and SIL OFL 1.1 with fsType=0 and no Reserved Font Name specified in the supplied notices. Include the transformed subset description, copyright, full licence and manifest in the distribution and notices. Standalone HTML carries machine-readable licence and copyright metadata. User fonts and fonts in `.komadoc` retain their own redistribution checks.

`text-font-assets.mjs` validates provenance, hashes, limits and licence. Only the seven binaries that pass those checks are exempt from text scanning. Manifest and notices are scanned. Secret checks continue.

Unit and integration tests for face declarations, readiness, integrity, font roles and HTML export cover actual WOFF2 bytes, invalid headers and truncated data, case and family handling, fallback, midstream cancellation, and keeping other exports active. The standalone HTML fixture includes seven pages, figures, CSV and STIX2. Stubbed font and print APIs do not replace rendering evidence. Keep source, Undo, math roles, clipboard and completion regressions.

Use the existing Properties field with native select, shared geometry, accessibility and both languages. Show theme default, mixed and custom values. Commit through the versioned appearance writer as one edit. Keep focus and history. Real appearance, overflow and assistive technology, OS IME, PDF and Office, native activation, first-download timing and offline behaviour need their own checks.

## Extracting original PDF characters

Chromium may use both a representative ToUnicode mapping and ActualText when code points share one glyph. Reviewed CJK faces share the glyph for U+65E5 and U+2F47. Verify the original text 日本語 exactly with ActualText-aware `pdftotext`, without normalising source or modifying the font. Use PDF.js for page count, dimensions, and no leaked notes. Joining its glyph runs is not a guarantee of original text. These external tools are only for verification.
