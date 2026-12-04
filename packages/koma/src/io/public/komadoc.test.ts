import JSZip from 'jszip'
import { expect, it } from 'vitest'
import { withoutFrozenTheme, withoutFrozenThemeFiles } from './frozen-theme.test-util'
import { KOMA_TEXT_TYPE, readKomaDoc, writeKomaDoc } from './komadoc'

it('writes a TextPack-derived document and keeps BOM, CRLF and resource bytes', async () => {
  const asset = new Uint8Array([0, 1, 255])
  const bytes = await writeKomaDoc({
    text: '[figure src=assets/図.png: 図]\n',
    syntax: 'koma',
    format: { bom: true, ending: '\r\n' },
    assets: [{ path: 'assets/図.png', bytes: asset, mediaType: 'image/png' }],
  })
  const zip = await JSZip.loadAsync(bytes, { checkCRC32: true })
  const info = JSON.parse((await zip.file('Content.textbundle/info.json')?.async('string')) ?? '{}')
  expect(info.version).toBe(2)
  expect(info.type).toBe(KOMA_TEXT_TYPE)
  expect(info.transient).toBe(false)
  expect(
    withoutFrozenTheme((await zip.file('Content.textbundle/text.koma')?.async('string')) ?? ''),
  ).toBe('\uFEFF[figure src=assets/図.png: 図]\r\n')
  const read = await readKomaDoc(bytes)
  expect(withoutFrozenTheme(read.source)).toBe('\uFEFF[figure src=assets/図.png: 図]\r\n')
  expect(withoutFrozenThemeFiles(read.assets)).toEqual([{ path: 'assets/図.png', bytes: asset }])
})

it('keeps unknown application metadata through an edit and resave', async () => {
  const info = {
    version: 2,
    type: KOMA_TEXT_TYPE,
    transient: false,
    'org.example.editor': { version: 2, custom: ['unchanged'] },
    [KOMA_TEXT_TYPE]: { version: 1, extra: 'keep' },
  }
  const first = await writeKomaDoc({ text: '[title: Old]', syntax: 'koma' }, [], info)
  const opened = await readKomaDoc(first)
  const second = await writeKomaDoc({ text: '[title: New]', syntax: 'koma' }, [], opened.info)
  const reread = await readKomaDoc(second)
  expect(withoutFrozenTheme(reread.source)).toBe('[title: New]')
  expect(reread.info).toEqual(info)
})

it('relocates references only in the package and refuses missing originals', async () => {
  const original = { text: '[figure src=figs/x.svg: ]', syntax: 'koma' as const }
  const bytes = await writeKomaDoc(original, [{ path: 'figs/x.svg', bytes: new Uint8Array([1]) }])
  const read = await readKomaDoc(bytes)
  expect(original.text).toBe('[figure src=figs/x.svg: ]')
  expect(read.source).toContain('assets/imported/figs/x.svg')
  await expect(writeKomaDoc({ text: '[figure src=figs/x.svg: ]', syntax: 'koma' })).rejects.toThrow(
    'Missing or unsupported',
  )
  await expect(
    writeKomaDoc({ text: '[table src=assets/data.csv: ]', syntax: 'koma' }),
  ).rejects.toThrow('Missing or unsupported')
})

it('does not accidentally include unreferenced owned data in a shared file', async () => {
  const bytes = await writeKomaDoc({
    text: '[title: Public]',
    syntax: 'koma',
    assets: [{ path: 'assets/private.csv', bytes: new Uint8Array([1]), mediaType: 'text/csv' }],
  })
  expect(withoutFrozenThemeFiles((await readKomaDoc(bytes)).assets)).toEqual([])
})

it('rejects source or resource names that cannot round-trip through UTF-8', async () => {
  await expect(writeKomaDoc({ text: '[title: \ud800]', syntax: 'koma' })).rejects.toThrow(
    'losslessly',
  )
  await expect(
    writeKomaDoc(
      {
        text: '[title: Safe]',
        syntax: 'koma',
        assets: [{ path: 'assets/\ud800.png', bytes: new Uint8Array([1]), mediaType: 'image/png' }],
      },
      [],
      undefined,
      true,
    ),
  ).rejects.toThrow('resource path')
})

it('AST-003 SLD-014: CSS resave keeps literal URLs, unknown metadata and unreferenced assets; new sharing omits unused assets', async () => {
  const text =
    '===\ncss: |\n  /* keep 😀 */\n  page{background:url("./assets/bg.svg")}\n===\n[title: Fictional]\n'
  const snapshot = {
    text,
    syntax: 'koma' as const,
    assets: [
      { path: 'assets/bg.svg', bytes: new Uint8Array([1]), mediaType: 'image/svg+xml' },
      { path: 'assets/unused.png', bytes: new Uint8Array([2]), mediaType: 'image/png' },
    ],
  }
  const metadata = {
    version: 2,
    type: KOMA_TEXT_TYPE,
    transient: false,
    'org.example.editor': { keep: true },
  }
  const saved = await readKomaDoc(await writeKomaDoc(snapshot, [], metadata, true))
  expect(withoutFrozenTheme(saved.source)).toBe(text)
  expect(saved.info).toEqual(metadata)
  expect(withoutFrozenThemeFiles(saved.assets)).toEqual(
    snapshot.assets.map(({ path, bytes }) => ({ path, bytes })),
  )
  const shared = await readKomaDoc(await writeKomaDoc(snapshot))
  expect(withoutFrozenThemeFiles(shared.assets).map((asset) => asset.path)).toEqual([
    'assets/bg.svg',
  ])
  expect(shared.info).not.toHaveProperty('org.example.editor')
})
