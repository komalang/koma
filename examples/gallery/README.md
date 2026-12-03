# Syntax gallery

One `.koma` file per topic, each drawn by the real engine beside its source. `gallery.json` says
what each example shows, its limitations, the spec items it covers and whether its syntax is
current, current but to be replaced, or not implemented yet. Every value, figure and name in the
examples is invented.

Display Markdown belongs inside an explicit `[main: …]` or another authored box. Text written outside any element is a box with no place in the page's flow: it is drawn, and on a page with frame tags it is reported with `flow-over-slots`. The examples are owned canonical fixtures; opening or formatting a user document never wraps its text automatically.

Build the viewer (it needs the built app and CLI):

```sh
npm run build && npm run build:cli && node scripts/gallery.mjs
```

The result is `dist-gallery/`: `index.html`, a PNG per page, the HTML and PDF exports, the sources
and a `manifest.json` of the checks run. Its links are relative, so it can be served from any path.

The current reference includes figure src with a caption, CSV/TSV table src, free lines/circles and the four official themes. CSV/TSV data lives in `assets/`; source-only downloads need these files as well as `figs/`. The generated editor tour uses the same CSV and figure manifest.

The HTML pairs source and rendered pages when generated; unit checks of the reader, resource resolution and package opening do not replace that visual review. PowerPoint exports freely placed lines as SVG images, not editable connectors; nested lines remain unsupported. Office does not receive embedded text fonts. The gallery build does not deploy the site.
