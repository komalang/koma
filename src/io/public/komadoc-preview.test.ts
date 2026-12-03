import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { readKomaDoc, writeKomaDoc } from './komadoc'
import { replaceKomaDocSource } from './komadoc-archive'
import { KOMA_TEXT_TYPE } from './komadoc-info'
import { komaDocPreview, PREVIEW_MAX_BYTES } from './komadoc-preview'
import { testPng } from './komadoc-preview.test-util'
import { shareKomaDoc } from './komadoc-share'

const deck = { text: '[title: Tide Pools]\n\n# Low Water\n', syntax: 'koma' as const }
const ROOT = 'Content.textbundle/'

/** A package holding `entries` beside its metadata and source, as another writer might make it. */
async function packageWith(
  entries: Record<string, Uint8Array | string>,
  options: { compression?: 'STORE' | 'DEFLATE'; platform?: 'UNIX' | 'DOS' } = {},
) {
  const zip = new JSZip()
  zip.file(`${ROOT}info.json`, JSON.stringify({ version: 2, type: KOMA_TEXT_TYPE }))
  zip.file(`${ROOT}text.koma`, deck.text)
  for (const [path, bytes] of Object.entries(entries)) zip.file(path, bytes)
  return zip.generateAsync({ type: 'uint8array', compression: options.compression ?? 'STORE' })
}

const same = (a: Uint8Array | undefined, b: Uint8Array | undefined) =>
  !!a && !!b && a.length === b.length && a.every((byte, at) => byte === b[at])

describe('KDOC-013 cover bounds', () => {
  it('KDOC-013 keeps a PNG within 640 by 1280 pixels and 256 KiB', () => {
    expect(same(komaDocPreview(testPng(640, 360)), testPng(640, 360))).toBe(true)
    expect(komaDocPreview(testPng(320, 1280))).toBeDefined()
    expect(komaDocPreview(testPng(641, 360))).toBeUndefined()
    expect(komaDocPreview(testPng(640, 1281))).toBeUndefined()
    expect(komaDocPreview(testPng(0, 360))).toBeUndefined()
    expect(komaDocPreview(testPng(64, 36, PREVIEW_MAX_BYTES))).toBeUndefined()
    expect(komaDocPreview(undefined)).toBeUndefined()
  })

  it('KDOC-013 refuses what is not a whole PNG', () => {
    const png = testPng(64, 36)
    // A JPEG, a PNG cut short before IEND, and one whose first chunk is not IHDR.
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...png.subarray(4)])
    const header = png.slice()
    header.set(new TextEncoder().encode('IDAT'), 12)
    for (const bytes of [jpeg, png.subarray(0, png.length - 4), header, new Uint8Array(64)])
      expect(komaDocPreview(bytes)).toBeUndefined()
  })
})

describe('KDOC-013 cover in a package', () => {
  it('KDOC-013 writes the cover beside the source and reads it back unchanged', async () => {
    const cover = testPng(640, 360)
    const bytes = await writeKomaDoc(deck, [], undefined, false, false, cover)
    const zip = await JSZip.loadAsync(bytes)
    expect(zip.file(`${ROOT}preview.png`)).not.toBeNull()
    const read = await readKomaDoc(bytes)
    expect(same(read.preview, cover)).toBe(true)
    // The cover is never one of the document's assets.
    expect(read.assets.some((asset) => asset.path.endsWith('preview.png'))).toBe(false)
  })

  it('KDOC-013 opens a package without a cover exactly as one with it, less the cover', async () => {
    const without = await readKomaDoc(await writeKomaDoc(deck))
    const withCover = await readKomaDoc(
      await writeKomaDoc(deck, [], undefined, false, false, testPng(64, 36)),
    )
    expect('preview' in without).toBe(false)
    const { preview, ...rest } = withCover
    expect(preview).toBeDefined()
    expect(rest).toEqual(without)
  })

  it('KDOC-013 leaves out a cover that is not a PNG within the bounds', async () => {
    for (const cover of [testPng(1280, 720), new TextEncoder().encode('not a picture')]) {
      const bytes = await writeKomaDoc(deck, [], undefined, false, false, cover)
      expect((await JSZip.loadAsync(bytes)).file(`${ROOT}preview.png`)).toBeNull()
    }
  })

  it('KDOC-013 opens a package whose cover is oversized, not a PNG or corrupt, without it', async () => {
    const corrupt = await packageWith({ [`${ROOT}preview.png`]: testPng(64, 36) })
    // Flip a byte of the stored cover: its checksum no longer matches.
    const at = corrupt.findIndex(
      (_, i) => corrupt[i] === 0x49 && corrupt[i + 1] === 0x48 && corrupt[i + 2] === 0x44,
    )
    corrupt[at + 6] = (corrupt[at + 6] ?? 0) ^ 0xff
    const packages = [
      await packageWith({ [`${ROOT}preview.png`]: testPng(64, 36, PREVIEW_MAX_BYTES + 1) }),
      await packageWith({ [`${ROOT}preview.png`]: testPng(2000, 1125) }),
      await packageWith({ [`${ROOT}preview.png`]: '<svg xmlns="http://www.w3.org/2000/svg"/>' }),
      // Far beyond every entry limit once unpacked, and never unpacked.
      await packageWith(
        { [`${ROOT}preview.png`]: new Uint8Array(24 * 1024 * 1024) },
        { compression: 'DEFLATE' },
      ),
      corrupt,
    ]
    for (const bytes of packages) {
      const read = await readKomaDoc(bytes)
      expect(read.source).toBe(deck.text)
      expect(read.preview).toBeUndefined()
    }
  })

  it('KDOC-013 still refuses a package whose cover entry is unsafe', async () => {
    await expect(
      readKomaDoc(await packageWith({ 'Content.textbundle/../preview.png': testPng(8, 8) })),
    ).rejects.toThrow()
    await expect(
      readKomaDoc(
        await packageWith({
          [`${ROOT}preview.png`]: testPng(8, 8),
          [`${ROOT}Preview.png`]: testPng(8, 8),
        }),
      ),
    ).rejects.toThrow()
    // Two entries with the very same name: the ZIP is patched, as JSZip keeps only one.
    const twice = await packageWith({
      [`${ROOT}preview.png`]: testPng(8, 8),
      [`${ROOT}previex.png`]: testPng(8, 8),
    })
    const name = new TextEncoder().encode('previex.png')
    for (let i = 0; i < twice.length - name.length; i++)
      if (name.every((byte, j) => twice[i + j] === byte)) twice[i + 6] = 0x77
    await expect(readKomaDoc(twice)).rejects.toThrow('Duplicate ZIP entry')
    const linked = new JSZip()
    linked.file(`${ROOT}info.json`, JSON.stringify({ version: 2, type: KOMA_TEXT_TYPE }))
    linked.file(`${ROOT}text.koma`, deck.text)
    linked.file(`${ROOT}preview.png`, '/outside', { unixPermissions: 0o120777 })
    await expect(
      readKomaDoc(await linked.generateAsync({ type: 'uint8array', platform: 'UNIX' })),
    ).rejects.toThrow('Symbolic links')
  })

  it('KDOC-013 keeps the cover through a source replacement and a sharing copy', async () => {
    const cover = testPng(640, 360)
    const bytes = await writeKomaDoc(deck, [], undefined, false, false, cover)
    const replaced = await replaceKomaDocSource(bytes, '[title: Tide Pools]\n\n# High Water\n')
    const read = await readKomaDoc(replaced)
    expect(read.source).toContain('# High Water')
    expect(same(read.preview, cover)).toBe(true)
    const shared = await readKomaDoc(await shareKomaDoc(deck, [], cover))
    expect(same(shared.preview, cover)).toBe(true)
    expect('preview' in (await readKomaDoc(await shareKomaDoc(deck)))).toBe(false)
  })
})
