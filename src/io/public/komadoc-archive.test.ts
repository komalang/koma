import JSZip from 'jszip'
import { expect, it } from 'vitest'
import { isFrozenThemePath, withoutFrozenTheme } from './frozen-theme.test-util'
import { openKomaDocFile, readKomaDoc, replaceKomaDocSource } from './komadoc-archive'
import { KOMA_TEXT_TYPE } from './komadoc-info'

async function fixture(source: string) {
  const zip = new JSZip()
  zip.file('Content.textbundle/info.json', JSON.stringify({ version: 2, type: KOMA_TEXT_TYPE }))
  zip.file('Content.textbundle/text.koma', source)
  return zip.generateAsync({ type: 'uint8array', compression: 'STORE' })
}

it('reads deflated TextPack content without extracting to disk', async () => {
  const zip = new JSZip()
  zip.file('Content.textbundle/info.json', JSON.stringify({ version: 2, type: KOMA_TEXT_TYPE }))
  zip.file('Content.textbundle/text.koma', '[title: Hello]\n')
  zip.file('Content.textbundle/assets/data.csv', 'name,value\nA,3\n')
  const result = await readKomaDoc(
    await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' }),
  )
  expect(result.source).toBe('[title: Hello]\n')
  expect(new TextDecoder().decode(result.assets[0]?.bytes)).toBe('name,value\nA,3\n')
})

it('accepts a TextBundle root named by the producing application', async () => {
  const zip = new JSZip()
  zip.file('Research.textbundle/info.json', JSON.stringify({ version: 2, type: KOMA_TEXT_TYPE }))
  zip.file('Research.textbundle/text.koma', '[title: Research]')
  zip.file('Research.textbundle/assets/data.csv', 'a,b\n1,2')
  const read = await readKomaDoc(await zip.generateAsync({ type: 'uint8array' }))
  expect(read.source).toBe('[title: Research]')
  expect(read.assets[0]?.path).toBe('assets/data.csv')
})

it('accepts a decomposed Unicode TextBundle root without changing its source or assets', async () => {
  const root = 'Re\u0301sume\u0301.textbundle'
  const zip = new JSZip()
  zip.file(`${root}/info.json`, JSON.stringify({ version: 2, type: KOMA_TEXT_TYPE }))
  zip.file(`${root}/text.koma`, '[title: 原稿]')
  zip.file(`${root}/assets/図.csv`, '値\n1')
  const read = await readKomaDoc(await zip.generateAsync({ type: 'uint8array' }))
  expect(read.source).toBe('[title: 原稿]')
  expect(read.assets[0]?.path).toBe('assets/図.csv')
})

it.each([
  'Content.textbundle/../evil.csv',
  'Content.textbundle/assets/../../outside',
  'other/data.csv',
  'Content.textbundle/executable.js',
])('rejects unsafe package path %s', async (path) => {
  const zip = new JSZip()
  zip.file('Content.textbundle/info.json', JSON.stringify({ version: 2, type: KOMA_TEXT_TYPE }))
  zip.file('Content.textbundle/text.koma', '[title: Kept]')
  zip.file(path, 'evil')
  await expect(readKomaDoc(await zip.generateAsync({ type: 'uint8array' }))).rejects.toThrow()
})

it('rejects missing or mismatched metadata, truncation and corrupted content', async () => {
  const wrong = new JSZip()
  wrong.file('Content.textbundle/info.json', '{"version":2,"type":"net.daringfireball.markdown"}')
  wrong.file('Content.textbundle/text.koma', '[title: Kept]')
  await expect(readKomaDoc(await wrong.generateAsync({ type: 'uint8array' }))).rejects.toThrow()
  const bytes = await fixture('[title: Kept]')
  await expect(readKomaDoc(bytes.subarray(0, bytes.length - 1))).rejects.toThrow()
  const corrupt = bytes.slice()
  const text = new TextEncoder().encode('[title: Kept]')
  const pos = corrupt.findIndex((_, index) =>
    text.every((byte, offset) => corrupt[index + offset] === byte),
  )
  expect(pos).toBeGreaterThan(0)
  corrupt[pos] = 88
  await expect(readKomaDoc(corrupt)).rejects.toThrow()
})

it('rejects ambiguous duplicate JSON metadata keys', async () => {
  const zip = new JSZip()
  zip.file('Content.textbundle/info.json', `{"version":1,"version":2,"type":"${KOMA_TEXT_TYPE}"}`)
  zip.file('Content.textbundle/text.koma', '[title: Kept]')
  await expect(readKomaDoc(await zip.generateAsync({ type: 'uint8array' }))).rejects.toThrow(
    'ambiguous',
  )
})

it('requires both the .komadoc name and the actual Koma archive format', async () => {
  const bytes = await fixture('[title: Valid]')
  const real = new File([new Uint8Array(bytes)], 'talk.komadoc')
  expect((await openKomaDocFile(real)).source).toBe('[title: Valid]')
  await expect(openKomaDocFile(new File([new Uint8Array(bytes)], 'talk.koma.zip'))).rejects.toThrow(
    'Not a .komadoc',
  )
  await expect(openKomaDocFile(new File(['ordinary text'], 'talk.komadoc'))).rejects.toThrow()
})

it('refuses portable name aliases and symbolic links in ZIP entries', async () => {
  const zip = new JSZip()
  zip.file('Content.textbundle/info.json', JSON.stringify({ version: 2, type: KOMA_TEXT_TYPE }))
  zip.file('Content.textbundle/text.koma', '[title: Kept]')
  zip.file('Content.textbundle/assets/é.png', 'a')
  zip.file('Content.textbundle/assets/é.png', 'b')
  await expect(readKomaDoc(await zip.generateAsync({ type: 'uint8array' }))).rejects.toThrow(
    'Duplicate ZIP entry',
  )

  const linked = new JSZip()
  linked.file('Content.textbundle/info.json', JSON.stringify({ version: 2, type: KOMA_TEXT_TYPE }))
  linked.file('Content.textbundle/text.koma', '[title: Kept]')
  linked.file('Content.textbundle/assets/link', '/outside', { unixPermissions: 0o120777 })
  await expect(
    readKomaDoc(await linked.generateAsync({ type: 'uint8array', platform: 'UNIX' })),
  ).rejects.toThrow('Symbolic links')
})

it('rejects a file and folder that normalize to the same path', async () => {
  const zip = new JSZip()
  zip.file('Content.textbundle/info.json', JSON.stringify({ version: 2, type: KOMA_TEXT_TYPE }))
  zip.file('Content.textbundle/text.koma', '[title: Kept]')
  zip.file('Content.textbundle/assets/foo', 'file')
  zip.file('Content.textbundle/assets/bar/test.csv', 'a,b')
  const bytes = await zip.generateAsync({ type: 'uint8array' })
  const old = new TextEncoder().encode('assets/bar/')
  const replacement = new TextEncoder().encode('assets/foo/')
  for (let i = 0; i <= bytes.length - old.length; i++) {
    if (old.every((value, index) => bytes[i + index] === value)) bytes.set(replacement, i)
  }
  await expect(readKomaDoc(bytes)).rejects.toThrow('file and directory')
})

it('rejects oversized declarations and deceptive compressed contents before adoption', async () => {
  const zip = new JSZip()
  zip.file('Content.textbundle/info.json', JSON.stringify({ version: 2, type: KOMA_TEXT_TYPE }))
  zip.file('Content.textbundle/text.koma', '[title: Kept]')
  zip.file('Content.textbundle/assets/data.csv', 'a'.repeat(100_000))
  const original = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
  const findEntry = (bytes: Uint8Array) => {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const target = new TextEncoder().encode('Content.textbundle/assets/data.csv')
    for (let i = 0; i + 46 + target.length < bytes.length; i++)
      if (
        view.getUint32(i, true) === 0x02014b50 &&
        target.every((value, index) => bytes[i + 46 + index] === value)
      )
        return i
    throw Error('Central directory entry not found')
  }
  const oversized = original.slice()
  new DataView(oversized.buffer).setUint32(findEntry(oversized) + 24, 17 * 1024 * 1024, true)
  await expect(readKomaDoc(oversized)).rejects.toThrow('too large')

  const deceptive = original.slice()
  new DataView(deceptive.buffer).setUint32(findEntry(deceptive) + 24, 100, true)
  await expect(readKomaDoc(deceptive)).rejects.toThrow()
  const streamed = await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    streamFiles: true,
  })
  new DataView(streamed.buffer).setUint32(findEntry(streamed) + 24, 100, true)
  await expect(readKomaDoc(streamed)).rejects.toThrow()
})

it('replaces only source content and retains exact unknown metadata, assets and directories', async () => {
  const zip = new JSZip()
  const info = `{\n  "version": 2, "type": "${KOMA_TEXT_TYPE}",\n  "org.example": {"unknown": [1, "kept"]}\n}\n`
  ;(zip as unknown as { comment: string | null }).comment = 'Archive note'
  zip.file('Research.textbundle/info.json', info, { comment: 'Metadata note' })
  zip.file('Research.textbundle/text.koma', '\uFEFF[title  : Original]\r\n', {
    comment: 'Source note',
  })
  zip.file('Research.textbundle/assets/unknown.bin', new Uint8Array([0, 255, 19]))
  zip.folder('Research.textbundle/assets/empty')
  const original = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
  const saved = await replaceKomaDocSource(original, '\uFEFF[title: Original]\r\n')
  const after = await JSZip.loadAsync(saved)
  expect((after as unknown as { comment: string | null }).comment).toBe('Archive note')
  expect(after.file('Research.textbundle/info.json')?.comment).toBe('Metadata note')
  expect(after.file('Research.textbundle/text.koma')?.comment).toBe('Source note')
  expect(await after.file('Research.textbundle/info.json')?.async('string')).toBe(info)
  // A source naming no theme gets the default frozen beside it (KDOC-011); the rest is kept.
  expect(
    withoutFrozenTheme((await after.file('Research.textbundle/text.koma')?.async('string')) ?? ''),
  ).toBe('\uFEFF[title: Original]\r\n')
  expect(await after.file('Research.textbundle/assets/unknown.bin')?.async('uint8array')).toEqual(
    new Uint8Array([0, 255, 19]),
  )
  expect(after.files['Research.textbundle/assets/empty/']?.dir).toBe(true)
  expect(
    Object.keys(after.files)
      .filter((name) => !isFrozenThemePath(name.slice('Research.textbundle/'.length)))
      .sort(),
  ).toEqual(Object.keys(zip.files).sort())
  expect((await readKomaDoc(original)).source).toBe('\uFEFF[title  : Original]\r\n')
  expect(await replaceKomaDocSource(saved, '\uFEFF[title: Original]\r\n')).toEqual(saved)
})

it('preserves valid archives that omit explicit directory entries', async () => {
  const zip = new JSZip()
  const info = JSON.stringify({ version: 2, type: KOMA_TEXT_TYPE })
  zip.file('NoDirs.textbundle/info.json', info, { createFolders: false })
  zip.file('NoDirs.textbundle/text.koma', '[title  : Old]', { createFolders: false })
  zip.file('NoDirs.textbundle/assets/fig.svg', '<svg/>', { createFolders: false })
  const before = await zip.generateAsync({ type: 'uint8array' })
  const after = await JSZip.loadAsync(await replaceKomaDocSource(before, '[title: Old]'))
  expect(
    Object.keys(after.files)
      .filter((name) => !isFrozenThemePath(name.slice('NoDirs.textbundle/'.length)))
      .sort(),
  ).toEqual(Object.keys(zip.files).sort())
  // No directory entries are added for the frozen theme either.
  expect(Object.keys(after.files).some((name) => name.endsWith('/'))).toBe(false)
  expect(await after.file('NoDirs.textbundle/assets/fig.svg')?.async('string')).toBe('<svg/>')
})
