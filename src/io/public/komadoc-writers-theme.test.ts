import { expect, it } from 'vitest'
import { readText } from '../../core/lang/text'
import { OFFICIAL_THEMES } from '../../core/model/themes/official-themes'
import { BUILT_IN_THEMES, DEFAULT_THEME } from '../../core/model/themes/theme'
import { namedThemeKomaDoc } from './frozen-theme.test-util'
import { readKomaDoc, writeKomaDoc } from './komadoc'
import { replaceKomaDocSource } from './komadoc-archive'
import { saveKomaDoc } from './komadoc-save'
import { shareKomaDoc } from './komadoc-share'
import { themeSnapshotReference } from './theme-snapshot'

const deck = (theme?: string) =>
  theme === undefined ? '[title: Fictional]\n' : `===\ntheme: ${theme}\n===\n\n[title: Fictional]\n`
const decoder = new TextDecoder()

/** A handle on bytes in memory, enough for saving a package in place. */
function fileHandle(initial: Uint8Array) {
  let bytes = initial.slice()
  const handle = {
    name: 'example.komadoc',
    kind: 'file',
    getFile: async () => new File([new Uint8Array(bytes)], 'example.komadoc'),
    createWritable: async () => {
      let staged = new Uint8Array()
      return {
        write: async (blob: Blob) => {
          staged = new Uint8Array(await blob.arrayBuffer())
        },
        close: async () => {
          bytes = staged
        },
        abort: async () => {},
      }
    },
  } as unknown as FileSystemFileHandle
  return { handle, bytes: () => bytes }
}

/** The package names its frozen theme, whose content is the built-in theme's. */
async function expectFrozen(bytes: Uint8Array, theme: keyof typeof OFFICIAL_THEMES) {
  const opened = await readKomaDoc(bytes)
  const reference = readText(opened.source.replace(/^﻿/, '')).settings.theme ?? ''
  expect(themeSnapshotReference(reference), reference).toBeDefined()
  const path = reference.replace(/^\.\//, '')
  const carried = opened.assets.find((asset) => asset.path === path)
  expect(carried && decoder.decode(carried.bytes)).toBe(OFFICIAL_THEMES[theme])
}

/** Every way a package is written: new, saved in place, shared, and its source replaced. */
const WRITERS: [string, (text: string) => Promise<Uint8Array>][] = [
  ['writeKomaDoc', (text) => writeKomaDoc({ text, syntax: 'koma' })],
  [
    'saveKomaDoc',
    async (text) => {
      const info = (await readKomaDoc(await writeKomaDoc({ text: '', syntax: 'koma' }))).info
      const original = await namedThemeKomaDoc('[title: Before]\n', info)
      const disk = fileHandle(original)
      await saveKomaDoc(disk.handle, original, { text, syntax: 'koma' }, [], info, () => true)
      return disk.bytes()
    },
  ],
  ['shareKomaDoc', (text) => shareKomaDoc({ text, syntax: 'koma' })],
  [
    'replaceKomaDocSource',
    async (text) => {
      const info = (await readKomaDoc(await writeKomaDoc({ text: '', syntax: 'koma' }))).info
      return replaceKomaDocSource(await namedThemeKomaDoc('[title: Before]\n', info), text)
    },
  ],
]

for (const [writer, write] of WRITERS)
  it(`KDOC-011: ${writer} packs a built-in theme frozen, named or the default`, async () => {
    for (const theme of BUILT_IN_THEMES) await expectFrozen(await write(deck(theme)), theme)
    await expectFrozen(await write(deck()), DEFAULT_THEME)
  })

it('KDOC-011: a theme using its own fonts cannot be packed, and says why', async () => {
  const source = '===\ntitle: Fonted\ncss: |\n  @font-face{font-family:F;src:url(f.woff2)}\n===\n'
  await expect(
    shareKomaDoc(
      {
        text: '===\ntheme: ./themes/fonted/theme.koma\n===\n\n[title: Fictional]\n',
        syntax: 'koma',
      },
      [
        { path: 'themes/fonted/theme.koma', bytes: new TextEncoder().encode(source) },
        { path: 'themes/fonted/f.woff2', bytes: new Uint8Array([1, 2, 3]) },
      ],
    ),
  ).rejects.toThrow(/font/i)
})
