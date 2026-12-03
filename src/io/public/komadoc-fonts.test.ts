import JSZip from 'jszip'
import { expect, it, vi } from 'vitest'
import { readKomaDoc, writeKomaDoc } from './komadoc'
import { replaceKomaDocSource } from './komadoc-archive'
import { newKomaDocInfo } from './komadoc-info'
import { saveKomaDoc } from './komadoc-save'
import { shareKomaDoc } from './komadoc-share'
import { createThemeSnapshot } from './theme-snapshot'

const bytes = (source: string) => new TextEncoder().encode(source)
const source = '===\ntheme: ./themes/local/theme.koma\n===\n[title: Fictional]\n'
const themeKoma = (css: string) =>
  `===\ntitle: Local\ncss: |\n  ${css.replaceAll('\n', '\n  ')}\n===\n`
const resources = (css: string) => [
  { path: 'themes/local/theme.koma', bytes: bytes(themeKoma(css)) },
]

it.each(['font/woff2', 'application/font-woff'])(
  'THM-005 SLD-014: shared package generation refuses unverified embedded %s fonts',
  async (mime) => {
    // Inert fictional bytes exercise resource admission; no third-party font is redistributed.
    const approved = resources(
      `@font-face { font-family: Fictional; src: url("data:${mime};base64,AAECAw==") }`,
    )
    const originals = approved.map((file) => new Uint8Array(file.bytes))
    await expect(shareKomaDoc({ text: source, syntax: 'koma' }, approved)).rejects.toThrow(
      'Font redistribution',
    )
    const fixed = await createThemeSnapshot('themes/local/theme.koma', approved)
    const snapshot = {
      text: source.replace(
        './themes/local/theme.koma',
        fixed.reference.replace('./themes/', './assets/themes/'),
      ),
      syntax: 'koma' as const,
      themeFiles: fixed.files.map((file) => ({ ...file, path: `assets/${file.path}` })),
    }
    // A valid content hash or the verified-closure flag is not a font permission record.
    await expect(writeKomaDoc(snapshot, [], undefined, true, true)).rejects.toThrow(
      'Font redistribution',
    )
    expect(approved.map((file) => file.bytes)).toEqual(originals)
  },
)

it('THM-005: ordinary embedded images remain packageable without changing CSS', async () => {
  const css =
    '.slide { background: url(data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=) }'
  const approved = resources(css)
  const opened = await readKomaDoc(await shareKomaDoc({ text: source, syntax: 'koma' }, approved))
  expect(opened.assets.find((file) => file.path.endsWith('/theme.koma'))?.bytes).toEqual(
    approved[0]?.bytes,
  )
})

it('THM-005 SLD-014: Koma theme snapshots and retained font files have no implicit redistribution approval', async () => {
  const theme =
    '===\ncss: |\n  @font-face{font-family:Fictional;src:url(data:font/woff2;base64,AAECAw==)}\n===\n'
  const fixed = await createThemeSnapshot('themes/local/theme.koma', [
    { path: 'themes/local/theme.koma', bytes: bytes(theme) },
  ])
  await expect(
    writeKomaDoc(
      {
        text: source.replace(
          './themes/local/theme.koma',
          fixed.reference.replace('./themes/', './assets/themes/'),
        ),
        syntax: 'koma',
        themeFiles: fixed.files.map((file) => ({ ...file, path: `assets/${file.path}` })),
      },
      [],
      undefined,
      true,
      true,
    ),
  ).rejects.toThrow('Font redistribution')
  const unused = await createThemeSnapshot('themes/local/theme.koma', [
    ...resources('.slide{color:red}'),
    { path: 'themes/local/unused.woff2', bytes: new Uint8Array([0, 1, 2, 3]) },
  ])
  await expect(
    shareKomaDoc({
      text: source.replace(
        './themes/local/theme.koma',
        unused.reference.replace('./themes/', './assets/themes/'),
      ),
      syntax: 'koma',
      themeFiles: unused.files.map((file) => ({ ...file, path: `assets/${file.path}` })),
    }),
  ).rejects.toThrow('Font redistribution')
})

it('THM-005 SLD-014: opening old bytes remains possible, but source rewrite and save cannot bypass font admission', async () => {
  const fixed = await createThemeSnapshot(
    'themes/local/theme.koma',
    resources(
      '@font-face{font-family:Fictional;src:url(data:application/font-woff;base64,AAECAw==)}',
    ),
  )
  const original = source.replace(
    './themes/local/theme.koma',
    fixed.reference.replace('./themes/', './assets/themes/'),
  )
  const zip = new JSZip()
  zip.file('Content.textbundle/info.json', JSON.stringify(newKomaDocInfo()))
  zip.file('Content.textbundle/text.koma', original)
  for (const file of fixed.files) zip.file(`Content.textbundle/assets/${file.path}`, file.bytes)
  const archive = await zip.generateAsync({ type: 'uint8array' })
  const before = new Uint8Array(archive)
  expect((await readKomaDoc(archive)).source).toBe(original)
  for (const next of [original, original.replace('Fictional', 'Edited')])
    await expect(replaceKomaDocSource(archive, next)).rejects.toThrow('Font redistribution')
  const createWritable = vi.fn()
  await expect(
    saveKomaDoc(
      { createWritable } as unknown as FileSystemFileHandle,
      archive,
      {
        text: original.replace('Fictional', 'Edited'),
        syntax: 'koma',
        themeFiles: fixed.files.map((file) => ({ ...file, path: `assets/${file.path}` })),
      },
      [],
      undefined,
      () => true,
    ),
  ).rejects.toThrow('Font redistribution')
  expect(createWritable).not.toHaveBeenCalled()
  expect(archive).toEqual(before)
})
