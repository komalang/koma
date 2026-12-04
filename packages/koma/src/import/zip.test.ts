import JSZip from 'jszip'
import { describe, expect, it } from 'vitest'
import { isZip, openZip, safeZipPath, ZIP_LIMITS, zipEntryNames } from './zip'

type Files = Record<string, string | Uint8Array>

async function archive(files: Files, options: JSZip.JSZipFileOptions = {}): Promise<Uint8Array> {
  const zip = new JSZip()
  for (const [name, data] of Object.entries(files)) zip.file(name, data, options)
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', platform: 'UNIX' })
}

/** The archive with every entry declaring `size` decompressed bytes, as a ZIP bomb may. */
function declaring(bytes: Uint8Array, size: number): Uint8Array {
  const copy = bytes.slice()
  const view = new DataView(copy.buffer)
  for (let at = 0; at + 4 <= copy.length; at++) {
    const signature = view.getUint32(at, true)
    if (signature === 0x04034b50) view.setUint32(at + 22, size, true)
    if (signature === 0x02014b50) view.setUint32(at + 24, size, true)
  }
  return copy
}

const limits = { ...ZIP_LIMITS, entryBytes: 100_000, totalBytes: 150_000 }

describe('IO-011: reading archives safely', () => {
  it('IO-011: an archive is recognised by its first bytes and listed without decompressing', async () => {
    const bytes = await archive({ 'deck/main.xml': '<deck/>', 'media/a.png': 'fictional' })
    expect(isZip(bytes)).toBe(true)
    expect(isZip(new TextEncoder().encode('# not an archive'))).toBe(false)
    expect(zipEntryNames(bytes)).toEqual(['deck/', 'deck/main.xml', 'media/', 'media/a.png'])
    expect(zipEntryNames(new Uint8Array([0x50, 0x4b, 0x03, 0x04]))).toBeUndefined()
  })

  it('IO-011: entries are read into memory, folders left out, text decoded', async () => {
    const zip = await openZip(await archive({ 'deck/main.xml': '\uFEFF<deck/>', 'a.bin': 'x' }))
    expect(zip.paths).toEqual(['deck/main.xml', 'a.bin'])
    expect(zip.has('deck/')).toBe(false)
    expect(await zip.readText('deck/main.xml')).toBe('<deck/>')
    expect(await zip.read('a.bin')).toEqual(new Uint8Array([0x78]))
    await expect(zip.read('missing.xml')).rejects.toMatchObject({ reason: 'unreadable' })
  })

  it('IO-011: a path that could leave its folder refuses the whole archive', async () => {
    for (const name of [
      '../evil.txt',
      'a/../../evil.txt',
      '/etc/evil',
      'C:/evil',
      'a\\b',
      'a//b',
      './a',
    ])
      expect(() => safeZipPath(name), name).toThrow(
        expect.objectContaining({ reason: 'unsafe-archive' }),
      )
    expect(safeZipPath('ppt/slides/slide1.xml')).toBe('ppt/slides/slide1.xml')
    expect(safeZipPath('ppt/media/')).toBe('ppt/media/')
    const escaping = await archive({ 'ok.xml': '<ok/>', '../evil.txt': 'fictional' })
    await expect(openZip(escaping)).rejects.toMatchObject({ reason: 'unsafe-archive' })
  })

  it('IO-011: a symbolic link or a name written twice refuses the archive', async () => {
    const linked = await archive({ link: 'deck/main.xml' }, { unixPermissions: 0o120777 })
    await expect(openZip(linked)).rejects.toMatchObject({ reason: 'unsafe-archive' })
    const zip = new JSZip()
    zip.file('Deck.xml', 'a')
    zip.file('deck.xml', 'b')
    const twice = await zip.generateAsync({ type: 'uint8array' })
    await expect(openZip(twice)).rejects.toMatchObject({ reason: 'unsafe-archive' })
  })

  it('IO-011: decompression stops at the cap on bytes produced, whatever sizes are declared', async () => {
    const bomb = await archive({ 'zeros.bin': new Uint8Array(200_000) })
    expect(bomb.length).toBeLessThan(2_000)
    // Declared honestly, it is refused before decompressing.
    await expect(openZip(bomb, limits)).rejects.toMatchObject({ reason: 'unsafe-archive' })
    // Declared small, it is stopped while decompressing.
    const lying = await openZip(declaring(bomb, 10), limits)
    await expect(lying.read('zeros.bin')).rejects.toMatchObject({
      reason: 'unsafe-archive',
      message: expect.stringContaining('more than 100000 bytes'),
    })
  })

  it('IO-011: what one archive produces is capped in total across its entries', async () => {
    const zip = await openZip(
      await archive({ 'a.bin': new Uint8Array(80_000), 'b.bin': new Uint8Array(80_000) }),
      limits,
    )
    expect((await zip.read('a.bin')).length).toBe(80_000)
    await expect(zip.read('b.bin')).rejects.toMatchObject({
      reason: 'unsafe-archive',
      message: expect.stringContaining('more than 150000 bytes'),
    })
  })

  it('IO-011: bytes that are not an archive, or one too large, are refused', async () => {
    await expect(openZip(new TextEncoder().encode('plain'))).rejects.toMatchObject({
      reason: 'unreadable',
    })
    const small = { ...ZIP_LIMITS, archiveBytes: 10 }
    await expect(openZip(await archive({ 'a.txt': 'x' }), small)).rejects.toMatchObject({
      reason: 'unsafe-archive',
    })
  })
})
