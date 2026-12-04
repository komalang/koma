# Math renderer boundary and MathJax 4

Status. MathJax 4 SVG with Fira, STIX Two and New Computer Modern is connected to the shared renderer, live editing and export under RND-003, RND-004 and THM-001. The Default theme and separate starting templates use the implemented theme settings. Acceptance in deployed and native environments remains separate.

## Source and theme

TeX and its source range are authoritative. The syntax tree and saved format carry neither SVG nor cache state. Engine-specific behavior stays inside the asynchronous `MathEngine` and `MathRenderer` boundary. It leaves room for KaTeX, CHTML or native MathML. SVG-only sinks explicitly reject other formats. Shipping every engine or exposing a renderer selector is outside the requirement.

A `theme.koma` document sets `mathFont` to `fira`, `stix2` or `newcm`. Fira is the fallback. Default uses New Computer Modern for familiar TeX forms. Talk and Report omit the setting and use Fira. Pass explicit MathJax font data, independent of MathJax's own implicit default. Use the same font for inline and display math. Body serif and sans-serif settings do not choose the font. Reject unknown names, URLs and split inline/display mappings instead of fetching arbitrary fonts. See [the Default theme and starting documents](koma-theme-snapshots.md#default-theme-and-starting-documents).

For per-element fonts (RND-003), inherit the CSS variable `--math-font: fira|stix2|newcm`. Read the resolved value where math is rendered so the cascade handles inner declarations and theme classes. Use the view's instance when there is no applicable value. Record the rendered font in `data-math-font` for PowerPoint's SVG rerender. Capture the page's computed value as `data-math-font-given` on detached HTML export copies. Each instance loads its font on first use.

Match the surrounding serif or sans-serif face and weight within `\text{…}` only. Render the rest of the expression at normal weight unless explicit TeX such as `\mathbf` or `\boldsymbol` requests bold. Roots, large operators and stretchable delimiters may lack bold glyphs, so synthesizing bold for all math would mix disparate stroke weights within an equation.

Pass the resolved theme font explicitly to the canvas, thumbnails, live editors, Viewer, Presenter, and output. Unsaved theme source can drive its own preview without changing a document's theme reference. Presenter revalidates accepted theme source and uses one instance for current slide, next slide and speaker notes. Native windows use the same app. A read-only preview accepts the optional `mathFont` in a verified snapshot and does not fetch other themes. CLI export preparation, diagnostics and layout checks resolve the same renderer and await math completion.

| Surface | Current behavior | Acceptance remaining |
| --- | --- | --- |
| Canvas, thumbnails, Viewer, Presenter, notes, native app and read-only preview | Shared MathJax 4 SVG and fit after completion | Actual GUI and assistive technology, both appearances, offline and CSP, native activation |
| In-place CodeMirror editor | Shared SVG. TeX is visible for expressions touched by the caret or selection | Actual IME, geometry and spacing, clipboard and viewport |
| Document and page Source and raw math input | Source and completion, without a math widget | Full editing and completion flow |
| HTML, PDF and PPTX measurement | Wait for the captured equations and reject failure or cancellation | Actual exported bytes and display, OS printing |
| PPTX display equations | Standalone path SVG using the measured font, with TeX alternative text | Office, PNG fallback and visual fidelity |
| PPTX inline equations | Existing conversion from TeX to text | Inline-math acceptance under EXP-005 |
| Mermaid labels | Mermaid's KaTeX or MathML processing | Outside the shared renderer |

## Cache, ownership and editing

Each immutable engine, font and options profile keeps a separate LRU of up to 256 promises. Share in-flight calculations with identical TeX and display mode. Evict rejected promises so later explicit requests can retry. Load the pinned local font ranges on demand (Fira 24, STIX Two 25, New Computer Modern 29). Reject external URLs and unknown extensions. Every SVG embeds its paths without depending on another equation's definitions or font files. Normalize MathJax's `ex` sizes and alignment to `em` using the math face's `x_height` (profile `isolated-v2-em`). Preserve the viewBox, glyphs and aspect ratio while keeping geometry independent of body font loading. The canvas, live editor, copy, HTML and PDF preparation, and PPTX display use the same derived SVG. TeX and file formats stay unchanged.

Synchronous rendering returns original TeX and a JSON source marker. Preserve CR, BOM and lone surrogate code units through HTML attributes on the way to the engine. Reject characters that cannot be serialized as XML. DOM writes require the root lease, document and render revisions, target identity, source marker, and connection. Removing and reinserting a node or changing and restoring its marker invalidates old work. Cancellation ends the lease without waiting for font promises. Sharing a calculation grants no authority to update a DOM node.

The app derives its ownership token from accepted MainDocument changes and the document and native revisions. CodeMirror widgets capture editor and host generations so Undo back to identical text does not reactivate obsolete work. The box editor invalidates from notifications about changes outside its visible range and refreshes derived display in a microtask to avoid nested editor updates. Composition start invalidates older requests before text changes. A fresh request follows settled composition. Font changes reconfigure through the same boundary. Completion affects DOM and measurement only, preserving source, selection and history.

HTML captures computed CSS, theme identity and detached DOM before waiting. Printing and PowerPoint measurement also block on their clones. Export passes the same renderer to measurement and generation and detects intervening font changes. On-screen failures keep original TeX and a reason. Outputs reject with `MathOutputError`. An error image in PowerPoint does not count as successful conversion. Rendering success does not verify mathematical meaning or fidelity on other systems.

## SVG and clipboard

Allow overflow at the equation's outer viewport. Nested SVGs assembling stretchable parts clip to their own viewports.

Start a new TeX parser and document for each equation so macros and labels cannot leak. Reject unsupported document-wide `label`, `ref` and `eqref`. Explicitly register supported scientific extensions and exclude automatic extension loading, arbitrary HTML and glyphs without paths. Serialize and escape title text as XML, reject active elements and external references, and parse CSS paint properties. Preserve concrete modern CSS colors and provide borders where needed. Reject unresolved variables, inheritance and URLs. Recolor fill and stroke while preserving TeX metadata.

Selection copy from ready SVG preserves surrounding prose and provides delimited TeX in plain text and SVG in rich HTML. Editing retains CodeMirror's source copy. Pending or failed equations copy visible TeX. Put the accessible name and status on the outer equation and avoid a duplicate reading of the SVG. System clipboard, assistive technology and selection in PDF require separate acceptance.

## Bundled fonts

Fira and STIX Two use the official `@mathjax/mathjax-fira-font` and `@mathjax/mathjax-stix2-font` packages at 4.1.3, the engine's version. They contain MathJax data derived from Fira Math and STIX Two, with package manifests declaring Apache-2.0 and no separate LICENSE or NOTICE files in those packages. Record this in the asset inventory and ship the engine notices and full Apache terms. See [MathJax font documentation](https://docs.mathjax.org/en/stable/output/fonts.html). This does not change user font admission for `.komadoc`.

`@mathjax/mathjax-newcm-font` 4.1.3 was already installed as MathJax's default. Its manifest declares Apache-2.0. Source fonts are New Computer Modern Math (Book), with the copyright attribution and GUST Font License retained by `scripts/math-font-sources.mjs`. The glyph metrics match CTAN's Book font. The GUST terms follow LPPL 1.3c or later with a request to rename derivatives. Devanagari ranges are excluded because their GPL font and distribution exceptions differ and the distribution exception does not cover modified glyph sets. Also omit the Braille, Cherokee, Cyrillic, polytonic Greek, Hebrew and IPA ranges to limit size. Missing glyphs inside `\text{…}` use the surrounding font. See the inventory for sources and full notice terms.

The shared SVG adapter already carries New Computer Modern's initial data. New material comprises an approximately 5 KB loader and 29 lazy range chunks totaling approximately 6.06 MB (2.0 MB gzip). In the web build, the shared adapter is approximately 1.46 MB (515 KB gzip). The initial Fira and STIX Two chunks are approximately 426 and 570 KB (159 and 214 KB gzip). Unused CHTML, WOFF and development files explain why installed packages are larger. The native library's approximately 33.77 MB (9.28 MB gzip) includes both fonts without the web splitting. These are artifact measurements.

Noto Sans and Serif CJK JP for body and Noto Sans Mono CJK JP for code use the connected 400 and 700 font roles and assets. See [Text typefaces](text-fonts.md) for license notices, fallback and output scope.

## Engine substitution

- `packages/koma/src/render/math-engine.ts` defines `MathEngine`, `MathDrawing` and `MATH_PARTS`. Measurement and diagnostics locate the drawing through `.math-render > svg` and assistive text through `[data-math-assistive]` without engine-specific selectors.
- `packages/koma/src/render/math-engine-contract.test.ts` exercises only the common interface. It checks local, sized SVG output, no network fetches, refusal of invalid TeX and unavailable glyphs, and macro isolation. Run the contract for a replacement engine.
- `render/math-dom.ts` rejects formats other than SVG. A future HTML engine requires either extending safe output and measurement to HTML or producing SVG before the sink.
- PowerPoint display equations require self-contained SVG. A replacement without SVG needs an explicit conversion or refusal path for those equations.
- Preserve the existing `mathFont` names or map them explicitly to equivalent fonts.

## Verification boundaries

Node and jsdom checks cover actual font paths and dimensions, cache separation, local ranges with no external fetch, glyph and option refusal, and propagation to canvas, BoxEditor, Presenter, VS Code preview and CLI export APIs. HTML, PrintDeck and real PPTX archive contents use the expected font. A delayed Fira result cannot replace newer STIX Two output. Tests retain copy, TeX, completion and Undo/Redo. Independent native, actual IME, Office, OS picker, PDF visual and browser offline/CSP acceptance have their own scopes. Earlier synchronous in-place geometry measurements do not establish MathJax 4 placement, and comparable benchmarks must await equation completion.

Exclude visible TeX placeholders from body font collection for math-only documents. That exclusion works together with em normalization to preserve math metrics across fonts. `math-text-fonts.test.ts` verifies SVG-only HTML needs no body font load, transfer or embedding, while mixed prose retains its font candidates. Measure real-browser placement and input timing separately.
