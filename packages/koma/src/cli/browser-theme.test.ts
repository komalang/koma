import { mkdir, mkdtemp, readFile, rm, symlink, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MAX_ASSET_BYTES } from '../io/public/document-assets'
import { exportInBrowser } from './browser'
import { readExportTheme } from './export-theme'
import { localFiles } from './local-files'

const roots: string[] = []
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'koma-export-theme-'))
  roots.push(root)
  const source = '===\ntitle: Sample\ntheme: ./theme\n===\n+++\n[title: Sample]\n'
  await writeFile(join(root, 'talk.koma'), source)
  await mkdir(join(root, 'theme'))
  return { root, source, file: join(root, 'talk.koma') }
}

describe('CLI-007: bounded theme input', () => {
  it('reads theme.koma, metadata, CSS, fonts and pictures without changing source bytes', async () => {
    const { root, source, file } = await fixture()
    const css = '.slide { color: red; }'
    await writeFile(join(root, 'theme/theme.css'), css)
    await writeFile(join(root, 'theme/theme.json'), '{"name":"Sample"}')
    await writeFile(join(root, 'theme/theme.koma'), '+++\n[title x=5% y=5% w=90% h=10%: Sample]\n')
    await writeFile(join(root, 'theme/font.woff2'), 'font')
    await writeFile(join(root, 'theme/image.svg'), '<svg/>')
    await writeFile(join(root, 'theme/private.txt'), 'excluded')
    const theme = await readExportTheme(await localFiles(file), source)
    expect(theme?.text).toEqual([
      ['theme.koma', '+++\n[title x=5% y=5% w=90% h=10%: Sample]\n'],
      ['theme.css', css],
      ['theme.json', '{"name":"Sample"}'],
    ])
    expect(theme?.assets).toEqual([
      ['font.woff2', 'data:font/woff2;base64,Zm9udA=='],
      ['image.svg', 'data:image/svg+xml;base64,PHN2Zy8+'],
    ])
    expect(await readFile(file, 'utf8')).toBe(source)
  })

  it('reads only the explicitly selected Koma theme and resolves assets beside it', async () => {
    const { root, file } = await fixture()
    const source = '===\ntitle: Sample\ntheme: ./theme/theme.koma\n===\n+++\n[title: Sample]\n'
    await writeFile(file, source)
    await writeFile(join(root, 'theme/theme.koma'), '+++\n[title: Custom]\n')
    await writeFile(join(root, 'theme/custom.koma'), 'excluded')
    await writeFile(join(root, 'theme/theme.css'), '.slide { background: url(image.svg) }')
    await writeFile(join(root, 'theme/image.svg'), '<svg/>')
    const files = await localFiles(file)
    const theme = await readExportTheme(files, source)
    expect(theme?.text).toEqual([
      ['theme.koma', '+++\n[title: Custom]\n'],
      ['theme.css', '.slide { background: url(image.svg) }'],
    ])
    expect(theme?.assets).toEqual([['image.svg', 'data:image/svg+xml;base64,PHN2Zy8+']])
    await expect(files.read('theme/custom.koma')).rejects.toThrow()
    await expect(files.readTheme('../theme/custom.koma')).rejects.toThrow()
    await expect(files.readTheme('theme/image.svg')).rejects.toThrow()
  })

  it.each(['custom.koma', 'Theme.koma', 'theme.KOMA'])(
    'rejects a theme document named %s before reading it',
    async (name) => {
      const { root, file } = await fixture()
      const source = `===\ntitle: Sample\ntheme: ./theme/${name}
===
+++
[title: Sample]
`
      await writeFile(file, source)
      await writeFile(join(root, 'theme', name), 'private example')
      const files = await localFiles(file)
      const read = vi.spyOn(files, 'readTheme')
      const list = vi.spyOn(files, 'list')
      await expect(readExportTheme(files, source)).rejects.toThrow(
        'theme documents must be named theme.koma',
      )
      expect(read).not.toHaveBeenCalled()
      expect(list).not.toHaveBeenCalled()
      expect(
        await exportInBrowser({ file, text: source, to: 'layout' }, { dist: root }),
      ).toMatchObject({
        problems: [
          {
            code: 'theme-folder',
            detail: expect.stringContaining('theme documents must be named theme.koma'),
          },
        ],
      })
      expect(await readFile(join(root, 'theme', name), 'utf8')).toBe('private example')
      expect(await readFile(file, 'utf8')).toBe(source)
    },
  )

  it('never follows symlinks or admits hidden, parent or arbitrary files', async () => {
    const { root, source, file } = await fixture()
    await writeFile(join(root, 'secret.json'), 'excluded')
    await symlink(join(root, 'secret.json'), join(root, 'theme/theme.json'))
    const files = await localFiles(file)
    expect((await readExportTheme(files, source))?.text).toEqual([])
    await expect(files.read('theme/theme.json')).rejects.toThrow()
    await expect(files.read('../secret.json')).rejects.toThrow()
    await expect(files.read('theme/.secret.json')).rejects.toThrow()
    await expect(files.read('secret.txt')).rejects.toThrow()
    await expect(files.read('theme/unrelated.koma')).rejects.toThrow()
    await expect(files.read('theme/missing.png')).rejects.toThrow()
  })

  it('refuses oversized theme resources before handing them to the page', async () => {
    const { root, source, file } = await fixture()
    const asset = join(root, 'theme/image.png')
    await writeFile(asset, '')
    await truncate(asset, MAX_ASSET_BYTES + 1)
    await expect(readExportTheme(await localFiles(file), source)).rejects.toThrow(/size limit/)
  })

  it('THM-002: reads nothing in the theme’s layouts/ folder', async () => {
    const { root, source, file } = await fixture()
    const before = await readExportTheme(await localFiles(file), source)
    await mkdir(join(root, 'theme/layouts'))
    await writeFile(join(root, 'theme/layouts/custom.html'), '<div data-slot="body"></div>')
    await writeFile(join(root, 'theme/layouts/band.svg'), '<svg/>')
    await writeFile(join(root, 'theme/layouts/notes.css'), 'page { color: red }')
    expect(await readExportTheme(await localFiles(file), source)).toEqual(before)
  })
})
