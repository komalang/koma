import { expect, it } from 'vitest'
import { readText } from '../../core/lang/text'
import { OFFICIAL_THEMES } from '../../core/model/themes/official-themes'
import { readKomaDoc } from './komadoc-archive'
import { shareKomaDoc } from './komadoc-share'
import { readText as readSource } from './text-format'
import { themeSnapshotReference } from './theme-snapshot'

const deck = (theme: string) => `===\ntheme: ${theme}\n===\n\n+++\n\n[title: Fictional]\n`
const decoder = new TextDecoder()

it.each(Object.keys(OFFICIAL_THEMES))(
  'KDOC-011: a deck on the built-in theme %s is packed with that theme frozen inside',
  async (name) => {
    const opened = await readKomaDoc(
      await shareKomaDoc({ ...readSource(deck(name)), syntax: 'koma' }),
    )
    const reference = readText(readSource(opened.source).text).settings.theme ?? ''
    expect(reference).not.toBe(name)
    expect(themeSnapshotReference(reference), reference).toBeDefined()
    const path = reference.replace(/^\.\//, '')
    expect(path.startsWith('assets/'), path).toBe(true)
    const theme = opened.assets.find((asset) => asset.path === path)
    expect(theme && decoder.decode(theme.bytes)).toBe(
      OFFICIAL_THEMES[name as keyof typeof OFFICIAL_THEMES],
    )
  },
)

it('KDOC-011: a deck that names no theme is packed with the default theme frozen inside', async () => {
  const opened = await readKomaDoc(
    await shareKomaDoc({ ...readSource('[title: Fictional]\n'), syntax: 'koma' }),
  )
  const reference = readText(readSource(opened.source).text).settings.theme ?? ''
  expect(themeSnapshotReference(reference), reference).toBeDefined()
  expect(opened.assets.some((asset) => asset.path === reference.replace(/^\.\//, ''))).toBe(true)
})

it('KDOC-011: shareKomaDoc relocates deck and page logos alongside an owned editable theme', async () => {
  const deckLogo = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4])
  const pageLogo = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 5, 6, 7, 8])
  const themeSource = OFFICIAL_THEMES.default
  const source = [
    '===',
    'theme: ./themes/studio/theme.koma',
    'logo: ./images/brand.png',
    '===',
    '',
    '+++',
    '[title: Cover]',
    '',
    '+++',
    '---',
    'logo: ./images/alt.png',
    '---',
    '[title: Second]',
    '',
  ].join('\n')
  const packed = await shareKomaDoc({ ...readSource(source), syntax: 'koma' }, [
    { path: 'themes/studio/theme.koma', bytes: new TextEncoder().encode(themeSource) },
    { path: 'images/brand.png', bytes: deckLogo },
    { path: 'images/alt.png', bytes: pageLogo },
  ])
  const opened = await readKomaDoc(packed)
  const parsed = readText(readSource(opened.source).text)
  expect(themeSnapshotReference(parsed.settings.theme ?? '')).toBeDefined()
  expect(parsed.settings.logo).toBe('assets/imported/images/brand.png')
  expect(opened.source).toContain('logo: assets/imported/images/alt.png')
  expect(opened.assets.find((a) => a.path === 'assets/imported/images/brand.png')?.bytes).toEqual(
    deckLogo,
  )
  expect(opened.assets.find((a) => a.path === 'assets/imported/images/alt.png')?.bytes).toEqual(
    pageLogo,
  )
  expect(
    opened.assets.some((a) => a.path === (parsed.settings.theme ?? '').replace(/^\.\//, '')),
  ).toBe(true)
})
