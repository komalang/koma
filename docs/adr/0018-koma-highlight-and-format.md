# ADR-0018: Koma syntax highlighting and formatting

Status. Accepted.

Highlighting (LANG-018) and formatting (LANG-019) follow the same language as the parser. Source is authoritative, formatting is explicit, and the language core is independent of DOM and CodeMirror (ADR-0016).

## Shared syntax

- `scanLines` in `packages/koma/src/core/lang/parser/lines.ts` classifies version lines, settings, page boundaries, tag openings and closings, one-line tags, comments, fenced content and prose. `readTag` in `packages/koma/src/core/lang/parser/tag.ts` reads tags. The parser, tokenizer and formatter share these primitives. Inline code and math use ranges from the language reader.
- The tokenizer returns roles, and `src/app/koma-syntax.css` applies `--ui-syntax-*` tokens through `koma-syntax-<tag>` classes. The Source pane and static samples rendered by `highlightKoma` use the same names. Highlighting in the pane meets 4.5:1 contrast, including mark and value roles, in both appearances.
- A page boundary is outside open fences and elements. Tokenizing a page body independently gives the same roles as tokenizing it in the full file. Cache per page and retokenize only changed pages.
- During IME composition, map existing decorations across changes and retokenize after composition ends.

## Embedded syntax and rendering

Classify speaker note delimiters as notes along with the body, with a subdued delimiter and regular text. Slot text uses normal color and weight 400. Only explicit lexical roles style emphasis, headings, links, code and math.

The scanner and tag reader establish the Koma boundaries. In embedded Markdown, use public CommonMark and GFM roles from `@lezer/markdown` and `@lezer/highlight`. Math takes precedence from the Koma parser. Unresolved bracketed text is not a link, and ordinary Markdown link or image brackets do not become Koma tags. The scanner isolates code and notes. Protected fences use the same public token roles, separating raw inline and block contents and markers.

Only complete settings blocks reach the existing `yaml` parser and CST. Map keys, quoted and plain strings, numbers, booleans, null, punctuation and comments to shared roles. Keep text the CST cannot recover. These roles leave settings interpretation, diagnostics and rendering unchanged. The definition of a standard highlighting role may differ from the limited Markdown rendered in slides.

`packages/koma/src/core/lang/format/highlight-standard.ts` is the narrow dependency exception for this pure source-to-range adapter. It depends on neither DOM, CodeMirror, nor other core modules. `@lezer/highlight` 1.2.5 is an MIT dependency. The web maps roles to light and dark syntax tokens. VS Code uses its built-in Markdown and YAML TextMate scopes, including theme settings, without adding a Koma-specific grammar or changing document source.

For math and quoted style values, layer TeX roles and CSS declaration roles only over known ranges. Decode JSON escapes in CSS for highlighting and map roles back to raw source positions. The core does not invoke the presentation CSS parser. Cache small declaration-role results by value across edits on other lines. Source and VS Code consume the shared roles.

Source and in-place TeX and code use the bundled JetBrains Mono WOFF2 without ligatures. The app shell retains the font and the OS monospace face supplies missing glyphs. Slide rendering and VS Code use their own theme or settings. In-place TeX retains slide text color and no app syntax background. During composition, reuse rendered math only for the same expression and render context. Keep unfinished rendering tied to its edit generation.

## Explicit formatting

Format structural lines and verified body margins with small line edits. Keep one-line elements when permitted. KomaDocs uses `MainDocument.format` for a single history operation and leaves Markdown documents alone. A selection extends through the whole elements it touches.

In an element body, at most two ASCII spaces per nesting level are structural. Further space is literal. A single-line element uses at most one ASCII space after the colon as syntax. For example, the body in `[label:  Text]` begins with one space. A one-line element containing only ordinary text stays on one line. Split other single-line elements only when the body semantics can be kept.

The tokenizer and parser use shared `payloadMargin` and scanner-derived `payloadMargins`. Remove structural margins consistently before passing body text to Markdown and Lezer, then map ranges back to raw UTF-16 positions. Indented code is disabled in these bodies, with fenced code available explicitly. Preserve excess paragraph whitespace in the tree and use `pre-wrap` where appropriate.

Only add missing structural indentation. Keep excess indentation and trailing spaces, empty lines, notes, BOM, original line endings and unknown text. Use the canonical reader to verify candidate settings, diagnostics and tree semantics independent of positions. Discard candidate body edits that change meaning. Respect unfinished regions and selection boundaries. Moves and duplicates update only the required structural prefix for the new depth. Open, close, focus and ordinary save do not format. In-place input maps rendered body text to raw source and supplies missing indentation only on lines actually changed.

Adding initial document settings inserts one blank line before the first page. Removing the last such block restores the canonical start boundary. Each Undo restores the exact preceding source, including excess original blank lines when undoing the addition. Keep untouched settings, comments and later pages. A BOM belongs to the file.

## Keyboard shortcut

Use physical `KeyF` with Shift+Alt or macOS Shift+Option (⌥⇧F). Format the selected elements when the Source pane has a nonempty selection. Otherwise format the document, including when the selection is hidden because focus is on the canvas. Suppress the generated text only when the command runs. Leave the key alone in IME (`isComposing` or key code 229), with Ctrl or Cmd (including AltGr), or in a text input or textarea. Show the shortcut in the menu, command palette and shortcut list.

On macOS Chromium, Playwright CDP checked the Option-produced Ï with an empty or nonempty Source selection, canvas focus, IME suppression, palette typing preserved, and one Undo. Native keyboards and IMEs, other browsers and operating systems, and non-US layouts have separate acceptance. Potential conflicts include Windows Alt-based browser menus and language switching, and Firefox access keys. Alternatives include scoping the shortcut to Source or leaving those environments with menu and palette entry points. Cmd/Ctrl+Alt+F overlaps AltGr text entry on some layouts. Cmd/Ctrl+Shift+F conventionally means search across files.

A separate regular-expression highlighter would diverge from parser behavior around fences, incomplete elements and literal square brackets. Serializing the syntax tree would discard intentional whitespace and comments. Sharing scanner roles and writing only targeted ranges keeps source stable across both features.
