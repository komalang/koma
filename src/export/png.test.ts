import { describe, expect, it, vi } from 'vitest'
import { copyPngToClipboard, exportPagePngName } from './png'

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
