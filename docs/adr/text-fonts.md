# Bundled text faces and output readiness

Accepted (THM-001, THM-015). Theme tuning and visual acceptance are separate.

## Font assets

Use pinned Japanese faces from [Noto CJK](https://github.com/notofonts/noto-cjk). These are Noto CJK JP, with their original family and name records.

| Role | Family and version | Weights | WOFF2 bytes |
| --- | --- | --- | --- |
| Default text | Noto Sans CJK JP 2.004 | 400, 500, 700 | 10,081,836 |
| Explicit serif | Noto Serif CJK JP 2.003 | 400, 700 | 9,541,956 |
| Code | Noto Sans Mono CJK JP 2.004 | 400, 700 | 6,699,228 |

The seven subsets total 26,323,020 bytes (25.10 MiB). The source OTFs total 133,593,472 bytes. Each subset keeps 12,337 cmap code points formed by intersecting JIS X 0213 representable in `shift_jis_2004` and the U+0020–2FFF and U+FF00–FFEF ranges with the original cmap. Fallback handles additional characters. Preserve source. Validate advance widths, name data, representative outline bounds, one glyph per code point, and Mono Latin and CJK widths.

Each subset is converted from CFF to TrueType (`glyf`) outlines, within one font unit of the original curves, by `scripts/text_font_outlines.py`. WOFF2's `glyf` transform makes the files about a third smaller, and WebKit's PDF writer embeds the faces as TrueType. The originals draw 290 or 291 groups of code points with one glyph per group: each Kangxi or CJK radical shares its unified ideograph's glyph (U+2F47 with U+65E5), and some punctuation shares too (U+0020 with U+00A0, U+301C with U+FF5E). Those glyphs are split. The unified ideograph, or else the code point without a compatibility decomposition, keeps the original. Each other code point gets a copy, placed right after the original in glyph order and added to every layout input the original belongs to: coverage, classes, substitution keys and kerning pairs. A copy therefore shapes exactly like the original, and a PDF's ToUnicode map names exactly one code point per glyph.

Use sans by default. The existing `font-family` field selects sans, serif, or code without a new storage key. A theme default clears the declaration. Preserve explicit stacks and variables as current values. The math role is independent. CSS matches or synthesises missing weights and italics. Medium covers 500 through 600. Serif and Mono 600 fall to 700. Share role matching through `TEXT_FONT_WEIGHTS` and `drawnTextFontWeight` in `core/model/text-font-roles.ts` across rendering, output, Properties, and `font-weight-unavailable`. Preserve authored weights. Variable fonts are outside the bundled set.

The [manifest](../../public/fonts/cjk/manifest.json) records source URLs, pinned commits, source and output SHA-256, versions, sizes and fsType. A normal build needs no downloads or Python. Regenerate only with matching OTFs supplied to `prepare-text-fonts.py` and FontTools 4.60.1 and Brotli 1.2.0. The TrueType conversion used Python 3.9.6. Any FontTools warning, such as layout coverage out of glyph order, stops the build.

## Loading and output

- Share one `@font-face` per face and local URLs. Use `font-display: swap`, then remeasure when ready. Math fallbacks do not drive text-font demand. Ready math carries its own paths and em metrics. Cache at most seven face promises per document. Parse and normalise family names without treating aliases or quoted commas as equal.
- A failure or 15-second timeout falls back. Reload is the recovery action. Check the build marker once and offer an update if the old build has been replaced (IO-006). Delayed callbacks must match the current view revision and lifetime. Use existing notifications and presenter status.
- The app entry declares `unicode-range` slices using `scripts/text-font-slices-plugin.ts` and the embed font assets. Mark the sliced entry with `data-koma-text-fonts` to prevent duplicate declarations. Load through `FontFaceSet.load` using visible characters and `A`. Preload the initial Latin subsets for sans 400 and 700 and mono 400. Whole faces remain for development, CLI export and embedded HTML. Slice ordering is fixed by `scripts/cjk-common.txt`.
- PDF, PowerPoint measurement and CLI preflight check that the demanded known family and weight load a face before measuring. `document.fonts.ready` alone cannot distinguish failure. Custom faces and complete glyph coverage need separate checks.
- Standalone HTML captures DOM, CSS, and face selection before waiting and embeds only relevant validated known faces, including fallback candidates. Validate bounded streamed bytes, WOFF2/TrueType header, length, and SHA-256 rather than accepting HTTP status or MIME alone. Missing, truncated, oversized, changed, or unverified files stop export with a reason. Use the supplied AbortSignal for fetch and streaming. Cancel and release a stream without waiting indefinitely for a lower-layer cancellation. Return no partial assets and keep other exports and shared face waits independent.
- The native host supplies a local resource root. Keep fonts as separate files within the permitted `font-src` policy and retain `connect-src 'none'`.
- Editable PowerPoint writes face names. Use the source family name for Medium without adding bold, and Bold for serif or mono 600. The export does not embed browser WOFF2. Office install, fallback and visual fidelity are separate checks.

## Licence and verification

The source files record Adobe copyright and SIL OFL 1.1 with fsType=0 and no Reserved Font Name specified in the supplied notices. Include the transformed subset description, copyright, full licence and manifest in the distribution and notices. Standalone HTML carries machine-readable licence and copyright metadata. User fonts and fonts in `.komadoc` retain their own redistribution checks.

`text-font-assets.mjs` validates provenance, hashes, limits and licence. Only the seven binaries that pass those checks are exempt from text scanning. Manifest and notices are scanned. Secret checks continue.

Unit and integration tests for face declarations, readiness, integrity, font roles and HTML export cover actual WOFF2 bytes, invalid headers and truncated data, case and family handling, fallback, midstream cancellation, and keeping other exports active. The standalone HTML fixture includes seven pages, figures, CSV and STIX2. Stubbed font and print APIs do not replace rendering evidence. Keep source, Undo, math roles, clipboard and completion regressions.

Use the existing Properties field with native select, shared geometry, accessibility and both languages. Show theme default, mixed and custom values. Commit through the versioned appearance writer as one edit. Keep focus and history. Real appearance, overflow and assistive technology, OS IME, PDF and Office, native activation, first-download timing and offline behaviour need their own checks.

## Extracting original PDF characters

Each code point has its own glyph, so Chromium and WebKit write one exact ToUnicode entry per glyph, and copying 日本語 from a PDF returns U+65E5, not the radical U+2F47. Verify the original text exactly with `pdftotext`, without normalising source. Use PDF.js for page count, dimensions, and no leaked notes. These external tools are only for verification.
