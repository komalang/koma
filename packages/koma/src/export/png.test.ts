// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { buildPageSvg, copyPngToClipboard, exportPagePngName } from './png'

describe('EXP-003: pictures in the page SVG are decoded at once, for WebKit', () => {
  it('stamps decoding="sync" and loading="eager" on every picture and keeps what else it says', () => {
    const template = document.createElement('template')
    template.innerHTML =
      '<section class="slide"><img src="data:image/png;base64,iVBORw0KGgo=" alt="Red" class="koma-picture" width="480" decoding="async" loading="lazy">' +
      '<div class="koma-crop" style="--crop-left: 0.1"><img src="data:image/jpeg;base64,/9j/4AAQ" alt=""></div></section>'
    const svg = buildPageSvg({
      content: template.content.cloneNode(true) as DocumentFragment,
      css: '.slide{background:url("data:image/png;base64,iVBORw0KGgo=")}',
      theme: 'fictional',
      width: 1920,
      height: 1080,
    })
    // Read as HTML: jsdom writes the wrapper's namespace twice, which an XML reader refuses.
    const images = [...new DOMParser().parseFromString(svg, 'text/html').querySelectorAll('img')]
    expect(images).toHaveLength(2)
    for (const img of images) {
      expect(img.getAttribute('decoding')).toBe('sync')
      expect(img.getAttribute('loading')).toBe('eager')
    }
    expect(images[0]?.getAttribute('src')).toBe('data:image/png;base64,iVBORw0KGgo=')
    expect(images[0]?.getAttribute('alt')).toBe('Red')
    expect(images[0]?.getAttribute('class')).toBe('koma-picture')
    expect(images[0]?.getAttribute('width')).toBe('480')
    expect(images[1]?.getAttribute('src')).toBe('data:image/jpeg;base64,/9j/4AAQ')
    expect(images[1]?.parentElement?.getAttribute('style')).toBe('--crop-left: 0.1')
    // The prepared page the caller kept is not changed.
    expect(template.content.querySelector('img')?.getAttribute('decoding')).toBe('async')
  })
})

describe('SLD-010, EXP-003: single-page PNG filename and clipboard copy', () => {
  it('derives <stem>-pNN.png using file/folder/title role-separation rules', () => {
    expect(exportPagePngName('Quarterly Review', 'talk-v2.koma', 3)).toBe('talk-v2-p03.png')
    expect(
      exportPagePngName('Quarterly Review', 'main.koma', 12, { folderName: 'q4-update' }),
    ).toBe('q4-update-p12.png')
    expect(exportPagePngName('Quarterly Review', 'main.koma', 1)).toBe('Quarterly Review-p01.png')
    expect(exportPagePngName(undefined, undefined, 2)).toBe('main-p02.png')
  })

  it('writes image/png to navigator.clipboard when supported and reports a clear error otherwise', async () => {
    const write = vi.fn().mockResolvedValue(undefined)
    const FakeClipboardItem = vi.fn(function (
      this: Record<string, unknown>,
      items: Record<string, Blob>,
    ) {
      this.items = items
    })
    vi.stubGlobal('navigator', { clipboard: { write } })
    vi.stubGlobal('ClipboardItem', FakeClipboardItem)
    try {
      const blob = new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' })
      await copyPngToClipboard(blob, 'unsupported')
      expect(write).toHaveBeenCalledTimes(1)
      expect(FakeClipboardItem).toHaveBeenCalledWith({ 'image/png': blob })
    } finally {
      vi.unstubAllGlobals()
    }

    vi.stubGlobal('navigator', {})
    vi.stubGlobal('ClipboardItem', undefined)
    try {
      const blob = new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' })
      await expect(copyPngToClipboard(blob, 'Clipboard image unsupported')).rejects.toThrow(
        'Clipboard image unsupported',
      )
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('invokes navigator.clipboard.write synchronously with Promise<Blob> before the blob resolves (Safari/WKWebView gesture)', async () => {
    const write = vi.fn().mockResolvedValue(undefined)
    const FakeClipboardItem = vi.fn(function (
      this: Record<string, unknown>,
      items: Record<string, Blob | Promise<Blob>>,
    ) {
      this.items = items
    })
    vi.stubGlobal('navigator', { clipboard: { write } })
    vi.stubGlobal('ClipboardItem', FakeClipboardItem)
    try {
      let resolveBlob!: (blob: Blob) => void
      const blobPromise = new Promise<Blob>((resolve) => {
        resolveBlob = resolve
      })
      const writing = copyPngToClipboard(blobPromise, 'unsupported')
      // Must be called synchronously in the same turn, before blobPromise settles.
      expect(write).toHaveBeenCalledTimes(1)
      expect(FakeClipboardItem).toHaveBeenCalledWith({ 'image/png': blobPromise })
      resolveBlob(new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' }))
      await writing
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
