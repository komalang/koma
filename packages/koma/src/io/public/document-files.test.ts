import JSZip from 'jszip'
import { expect, it } from 'vitest'
import { collectDocumentFiles } from './document-files'
import { writeDocumentArchive, writeDocumentPackage } from './document-package.test-util'

it('SLD-014: captures exact BOM/CRLF source and every owned original/derived byte', async () => {
  const original = new Uint8Array([1, 2, 3])
  const collecting = collectDocumentFiles(
    {
      text: '[main: 日本語 😀]\n',
      syntax: 'koma',
      format: { ending: '\r\n', bom: true },
      assets: [
        { path: 'assets/original.pdf', bytes: original, mediaType: 'application/pdf' },
        { path: 'assets/page.svg', bytes: new Uint8Array([4, 5]), mediaType: 'image/svg+xml' },
      ],
    },
    'Talk.koma',
  )
  original[0] = 99
  const files = await collecting
  expect(files.map((file) => file.path)).toEqual([
    'Talk.koma',
    'assets/original.pdf',
    'assets/page.svg',
  ])
  expect(new TextDecoder('utf-8', { ignoreBOM: true }).decode(files[0]?.bytes)).toBe(
    '\uFEFF[main: 日本語 😀]\r\n',
  )
  expect(files[1]?.bytes).toEqual(new Uint8Array([1, 2, 3]))
  expect(files.every((file) => /^[a-f0-9]{64}$/.test(file.sha256))).toBe(true)
})

it.each([
  ['assets/a.png', 'assets/A.PNG'],
  ['assets/é.png', 'assets/é.png'],
  ['assets/a.png', 'assets/a.png/b.svg'],
  ['main.koma/a.png'],
])(
  'SLD-014: refuses nonportable file trees before archive or disk writes: %j',
  async (...paths) => {
    const assets = paths.map((path) => ({
      path,
      bytes: new Uint8Array([1]),
      mediaType: path.endsWith('.svg') ? 'image/svg+xml' : 'image/png',
    }))
    await expect(
      collectDocumentFiles({ text: '[main: Kept]', syntax: 'koma', assets }),
    ).rejects.toThrow()
  },
)

it('SLD-014: browser Blob and native byte archive share the same complete file collection', async () => {
  const snapshot = {
    text: '[main: Package]\n',
    syntax: 'koma' as const,
    assets: [{ path: 'figs/x.svg', bytes: new Uint8Array([9]), mediaType: 'image/svg+xml' }],
  }
  const bytes = await writeDocumentArchive(snapshot)
  const browser = await writeDocumentPackage(snapshot)
  for (const value of [bytes, new Uint8Array(await browser.arrayBuffer())]) {
    const zip = await JSZip.loadAsync(value, { checkCRC32: true })
    expect(
      Object.keys(zip.files)
        .filter((name) => !zip.files[name]?.dir)
        .sort(),
    ).toEqual(['deck.koma', 'figs/x.svg'])
    expect(await zip.file('deck.koma')?.async('string')).toBe(snapshot.text)
    expect(await zip.file('figs/x.svg')?.async('uint8array')).toEqual(snapshot.assets[0]?.bytes)
  }
})

it('SLD-014: approved generic resources preserve raw CSS/JSON/font bytes without pretending to be images', async () => {
  const font = new Uint8Array([0, 255, 1]),
    css = new Uint8Array([239, 187, 191, 97, 13, 10])
  const pending = writeDocumentArchive({ text: '[main: Kept]\n', syntax: 'koma' }, 'deck.koma', [
    { path: 'themes/local/theme.css', bytes: css },
    { path: 'themes/local/fonts/local.woff2', bytes: font },
  ])
  font.fill(0)
  css.fill(0)
  const zip = await JSZip.loadAsync(await pending)
  expect(await zip.file('themes/local/theme.css')?.async('uint8array')).toEqual(
    new Uint8Array([239, 187, 191, 97, 13, 10]),
  )
  expect(await zip.file('themes/local/fonts/local.woff2')?.async('uint8array')).toEqual(
    new Uint8Array([0, 255, 1]),
  )
})

it.each([
  ['Figs/a.png', 'figs/b.png'],
  ['é/a.png', 'é/b.png'],
  ['theme.css', 'THEME.CSS'],
  ['theme.css', 'theme.css/local.woff2'],
  ['../escape.css'],
])(
  'SLD-014: generic resources refuse aliases and file/directory collisions before collection: %j',
  async (...paths) => {
    await expect(
      collectDocumentFiles(
        { text: '[main: Kept]', syntax: 'koma' },
        'deck.koma',
        paths.map((path) => ({ path, bytes: new Uint8Array([1]) })),
      ),
    ).rejects.toThrow()
  },
)

it('THM-002 FMT-001: an exact copy retains mixed source endings and rejects unrelated or invalid bytes', async () => {
  const { readText } = await import('./text-format')
  const raw = '\ufeff===\r\ntitle: Fictional\n===\r\n[title: 保持 😀]\n'
  const bytes = new Uint8Array(new TextEncoder().encode(raw))
  const parsed = readText(raw)
  const snapshot = { ...parsed, syntax: 'koma' as const }
  const files = await collectDocumentFiles(snapshot, 'theme.koma', [], bytes)
  expect(files[0]?.bytes).toEqual(bytes)
  await expect(
    collectDocumentFiles({ ...snapshot, text: 'different' }, 'theme.koma', [], bytes),
  ).rejects.toThrow('disagree')
  await expect(
    collectDocumentFiles(snapshot, 'theme.koma', [], new Uint8Array([0xff])),
  ).rejects.toThrow()
})
