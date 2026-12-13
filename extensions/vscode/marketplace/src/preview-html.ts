/** The preview Webview's document: a quiet 36px toolbar above the slide viewport. */

const icon = (path: string, extra = '') =>
  `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${extra}>${path}</svg>`

export const ICONS = {
  previous: icon('<path d="M10 3.5 5.5 8l4.5 4.5"/>'),
  next: icon('<path d="m6 3.5 4.5 4.5L6 12.5"/>'),
  zoomOut: icon('<path d="M3.5 8h9"/>'),
  zoomIn: icon('<path d="M8 3.5v9M3.5 8h9"/>'),
  // An arrow rising out of an open box (share / export), never a download arrow.
  export: icon(
    '<path d="M8 10V1.75M5.25 4.5 8 1.75l2.75 2.75"/><path d="M5.5 6.5H4.25c-.55 0-1 .45-1 1v6c0 .55.45 1 1 1h7.5c.55 0 1-.45 1-1v-6c0-.55-.45-1-1-1H10.5"/>',
  ),
  chevron: icon('<path d="m4 6 4 4 4-4"/>', ' class="chevron"'),
}

export function previewHtml({
  origin,
  nonce,
  url,
}: {
  /** The Webview's resource origin (`webview.cspSource`). */
  origin: string
  nonce: string
  /** The Webview URL of a file in the preview runtime folder. */
  url: (...paths: string[]) => string
}): string {
  // connect-src admits only the extension's own runtime files: exports embed its text fonts.
  return `<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${origin} data:; font-src ${origin} data:; style-src ${origin} 'unsafe-inline'; script-src 'nonce-${nonce}'; connect-src ${origin} data:;"><meta name="koma-text-font-root" content="${url('fonts', 'cjk')}"><link rel="stylesheet" href="${url('preview.css')}"></head><body data-koma-preview>
<header class="toolbar" role="toolbar" aria-label="Slide preview">
  <div class="toolbar-group toolbar-start"></div>
  <div class="toolbar-group toolbar-center">
    <button id="previous" type="button" aria-label="Previous slide" title="Previous slide (←)">${ICONS.previous}</button>
    <button id="position" class="position" type="button" title="Go to slide…" aria-live="polite"></button>
    <input id="jump" class="jump" type="text" inputmode="numeric" autocomplete="off" aria-label="Slide number" hidden>
    <button id="next" type="button" aria-label="Next slide" title="Next slide (→)">${ICONS.next}</button>
  </div>
  <div class="toolbar-group toolbar-end">
    <button id="zoom-out" type="button" aria-label="Zoom out" title="Zoom out">${ICONS.zoomOut}</button>
    <button id="zoom" class="zoom-label" type="button" aria-label="Reset zoom to fit">Fit</button>
    <button id="zoom-in" type="button" aria-label="Zoom in" title="Zoom in">${ICONS.zoomIn}</button>
    <span class="divider" role="separator" aria-orientation="vertical"></span>
    <button id="export" class="export" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="export-menu" title="Export slides">${ICONS.export}<span>Export</span>${ICONS.chevron}</button>
    <div id="export-menu" class="menu" role="menu" aria-label="Export format" hidden>
      <button type="button" role="menuitem" data-format="pdf">PDF</button>
      <button type="button" role="menuitem" data-format="html">HTML</button>
      <button type="button" role="menuitem" data-format="pptx">PowerPoint (.pptx)</button>
    </div>
  </div>
</header>
<p id="preview-status" role="status"></p><div id="viewport"><main id="preview" aria-label="Slide preview"></main></div>
<script type="module" nonce="${nonce}" src="${url('preview.js')}"></script></body></html>`
}
