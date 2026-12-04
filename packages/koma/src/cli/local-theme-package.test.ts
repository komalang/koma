import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import type { exportInBrowser } from './browser'
import { localFiles } from './local-files'
import { collectLocalThemePackage, UnverifiedThemeFont } from './local-theme-package'

const roots: string[] = []
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
})
const encode = (text: string) => new TextEncoder().encode(text)
const source = '===\ntheme: themes/fictional/theme.koma\n===\n[title: Fictional]\n'
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'koma-theme-package-'))
  roots.push(root)
  const file = join(root, 'deck.koma')
  const raw = `\ufeff${source.replaceAll('\n', '\r\n')}`
  await writeFile(file, raw)
  await mkdir(join(root, 'themes/fictional'), { recursive: true })
  const theme = {
    path: 'themes/fictional/theme.koma',
    bytes: encode('===\ntitle: Fictional\n===\n'),
  }
  const image = { path: 'themes/fictional/mark.svg', bytes: encode('<svg/>') }
  for (const item of [theme, image]) await writeFile(join(root, item.path), item.bytes)
  const version = (await (await localFiles(file)).read('deck.koma')).revision
  const prepare = vi.fn<typeof exportInBrowser>().mockResolvedValue({ themeFiles: [theme, image] })
  return { root, file, raw, theme, image, version, prepare }
}
it('CLI-009 AST-003: copies validated bytes without rewriting source or theme', async () => {
  const f = await fixture()
  const captured = await collectLocalThemePackage(f.file, f.root, source, f.version, f.prepare)
  expect(captured).toEqual([f.theme, f.image])
  const first = captured.at(0)
  if (!first) throw Error('Missing theme')
  first.bytes[0] = 0
  expect(f.theme.bytes[0]).not.toBe(0)
  expect(await readFile(f.file, 'utf8')).toBe(f.raw)
  expect(await readFile(join(f.root, f.theme.path))).toEqual(Buffer.from(f.theme.bytes))
})
it('CLI-009: refuses stale revisions and caller-supplied theme changes before reading dependencies', async () => {
  const f = await fixture()
  await expect(
    collectLocalThemePackage(f.file, f.root, source, 'stale', f.prepare),
  ).rejects.toThrow('Document changed')
  await expect(
    collectLocalThemePackage(
      f.file,
      f.root,
      source.replace('fictional', 'other'),
      f.version,
      f.prepare,
    ),
  ).rejects.toThrow('Document changed')
  expect(f.prepare).not.toHaveBeenCalled()
})
it.each(['source', 'image', 'theme', 'missing'] as const)(
  'CLI-009: refuses a %s change during preparation',
  async (which) => {
    const f = await fixture()
    f.prepare.mockImplementation(async () => {
      if (which === 'source') await writeFile(f.file, '[title: External]\n')
      else if (which === 'missing') await rm(join(f.root, f.image.path))
      else
        await writeFile(join(f.root, which === 'image' ? f.image.path : f.theme.path), 'external')
      return { themeFiles: [f.theme, f.image] }
    })
    await expect(
      collectLocalThemePackage(f.file, f.root, source, f.version, f.prepare),
    ).rejects.toThrow()
    if (which === 'source') expect(await readFile(f.file, 'utf8')).toBe('[title: External]\n')
    else expect(await readFile(f.file, 'utf8')).toBe(f.raw)
  },
)
it('CLI-009: refuses unverified local fonts and dependencies outside the selected theme', async () => {
  const f = await fixture()
  f.prepare.mockResolvedValue({
    themeFiles: [f.theme, { path: 'themes/fictional/font.woff2', bytes: encode('font') }],
  })
  await expect(
    collectLocalThemePackage(f.file, f.root, source, f.version, f.prepare),
  ).rejects.toBeInstanceOf(UnverifiedThemeFont)
  for (const path of [
    'other.svg',
    'themes/fictional/other.koma',
    'themes/fictional/../private.svg',
  ]) {
    f.prepare.mockResolvedValue({ themeFiles: [f.theme, { path, bytes: encode('private') }] })
    await expect(
      collectLocalThemePackage(f.file, f.root, source, f.version, f.prepare),
    ).rejects.toThrow()
  }
  expect(await readFile(f.file, 'utf8')).toBe(f.raw)
})
