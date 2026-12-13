/**
 * Exports drawn in the preview Webview with Koma's public export pipeline (EXP-001, EXP-002,
 * EXP-004): the same HTML snapshot, measurement and PowerPoint writer `koma export` uses. The
 * Webview is Chromium, so HTML and PowerPoint need nothing else; PDF is printed from the print
 * HTML made here by a local Chrome, Chromium or Edge in the extension host.
 */
import { deckTitle, type Document } from '@language/core/model/deck'
import { exportTitle } from '@language/export/files'
import { buildHtml, prepareHtmlSnapshot } from '@language/export/html'
import { measureSlides } from '@language/export/measure'
import type { deckOf } from '@language/export/page/prepare-deck'
import { buildPptx } from '@language/export/pptx/pptx'
import { escapeHtml } from '@language/render/html'
import type { ExportDrawing } from './preview-protocol'

export interface DrawnDeck {
  prepared: Awaited<ReturnType<typeof deckOf>>
  /** The slides shown, without `skip: true` pages. */
  deck: Document
  images: ReadonlyMap<string, string>
  name: string
}

/** Styles of the Webview itself that an exported file must not inherit. */
const FOREIGN_STYLES = 'style#_defaultStyles'

/**
 * Run `work` without VS Code's default Webview styles, so the export reads only the slides'
 * styles, as the command line's export page does. The preview's own rules are scoped to
 * `[data-koma-preview]` and never match an exported document.
 */
async function withoutWebviewStyles<T>(work: () => Promise<T>): Promise<T> {
  const held = [...document.querySelectorAll<HTMLStyleElement>(FOREIGN_STYLES)].map((style) => ({
    style,
    parent: style.parentNode,
    next: style.nextSibling,
  }))
  for (const { style } of held) style.remove()
  try {
    return await work()
  } finally {
    for (const { style, parent, next } of held) parent?.insertBefore(style, next)
  }
}

async function base64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let text = ''
  for (let i = 0; i < bytes.length; i += 0x8000)
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(text)
}

/** A document that prints one slide per page at the deck's size, as `PrintDeck` lays it out. */
export function printDocument(snapshot: {
  markup: string
  css: string
  theme: string | undefined
  title: string
  size: { width: string; height: string }
}): string {
  const { width, height } = snapshot.size
  return [
    '<!doctype html>',
    `<html${snapshot.theme ? ` data-deck-theme="${escapeHtml(snapshot.theme)}"` : ''}>`,
    '<head><meta charset="utf-8">',
    `<title>${escapeHtml(snapshot.title)}</title>`,
    `<style>${snapshot.css}</style>`,
    `<style>@page { size: ${width} ${height}; margin: 0; }`,
    'html, body { margin: 0; padding: 0; }',
    '.print-deck .slide { contain: size; break-after: page; print-color-adjust: exact; -webkit-print-color-adjust: exact; }',
    '.print-deck .slide:last-child { break-after: auto; }</style>',
    '</head><body>',
    `<div class="print-deck" style="--page-width: ${width}; --page-height: ${height}">`,
    snapshot.markup,
    '</div></body></html>',
  ].join('\n')
}

/** The exported file's content: text for HTML, base64 for PowerPoint. */
export async function drawExport(
  drawing: ExportDrawing,
  { prepared, deck, images, name }: DrawnDeck,
): Promise<{ data: string; encoding: 'utf8' | 'base64' }> {
  const title = exportTitle(deckTitle(prepared.deck), name)
  const options = {
    mathRenderer: prepared.mathRenderer,
    images,
    tables: new Map(),
    animationContext: prepared.animationContext,
  }
  return withoutWebviewStyles(async () => {
    if (drawing === 'html')
      return { data: await buildHtml(deck, { ...options, title }), encoding: 'utf8' as const }
    if (drawing === 'print-html') {
      const snapshot = await prepareHtmlSnapshot(deck, { ...options, hideAfterFirst: false })
      const size = deck.page.print ?? {
        width: `${deck.page.width}px`,
        height: `${deck.page.height}px`,
      }
      return {
        data: printDocument({ ...snapshot, title, size }),
        encoding: 'utf8' as const,
      }
    }
    const measured = await measureSlides(deck, options)
    const file = await buildPptx(measured, deck.page, title, prepared.mathRenderer)
    return { data: await base64(file), encoding: 'base64' as const }
  })
}
