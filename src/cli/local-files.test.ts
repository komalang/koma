import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  symlink,
  utimes,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { localFiles } from './local-files'

const roots: string[] = []
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
})
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'koma-open-'))
  roots.push(root)
  await writeFile(join(root, 'deck.koma'), '\uFEFF[title: 仮の結果]\r\n')
  await mkdir(join(root, 'figs'))
  await writeFile(join(root, 'figs/a.svg'), '<svg/>')
  return { root, files: await localFiles(join(root, 'deck.koma')) }
}
it('CLI-009: reads the selected document and allowed resources, not sibling source or hidden files', async () => {
  const { root, files } = await fixture()
  await writeFile(join(root, 'private.txt'), 'private')
  await writeFile(join(root, 'other.koma'), '[title: Other]')
  await writeFile(join(root, '.private.svg'), 'private')
  expect(await files.list()).toEqual(['figs/a.svg'])
  expect((await files.read('deck.koma')).bytes.toString()).toBe('\uFEFF[title: 仮の結果]\r\n')
  for (const path of [
    '../outside.svg',
    '/etc/passwd',
    'figs/../deck.koma',
    'private.txt',
    'other.koma',
    '.private.svg',
    'figs\\a.svg',
  ])
    await expect(files.read(path)).rejects.toThrow()
})
it('CLI-009: refuses a ZIP masquerading as a local Koma document without changing it', async () => {
  const { root } = await fixture()
  const bytes = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00])
  const path = join(root, 'disguised.koma')
  await writeFile(path, bytes)
  await expect(localFiles(path)).rejects.toThrow()
  expect(await readFile(path)).toEqual(bytes)
})
it('CLI-009: rejects source and resource symlinks and preserves outside bytes', async () => {
  const { root, files } = await fixture()
  const outside = await mkdtemp(join(tmpdir(), 'koma-open-outside-'))
  roots.push(outside)
  await writeFile(join(outside, 'protected.svg'), 'outside-original')
  await symlink(join(outside, 'protected.svg'), join(root, 'figs/escaped.svg'))
  await expect(files.read('figs/escaped.svg')).rejects.toThrow()
  await expect(files.createAsset('../protected.svg', Buffer.from('wrong'))).rejects.toThrow()
  expect(await readFile(join(outside, 'protected.svg'), 'utf8')).toBe('outside-original')
  await symlink(join(root, 'deck.koma'), join(root, 'figs/link.svg'))
  await expect(files.read('figs/link.svg')).rejects.toThrow()
  await symlink(join(root, 'figs'), join(root, 'linked'))
  await expect(files.read('linked/a.svg')).rejects.toThrow()
  await symlink(join(root, 'deck.koma'), join(root, 'alias.koma'))
  await expect(localFiles(join(root, 'alias.koma'))).rejects.toThrow()
  expect(await files.list()).toEqual(['figs/a.svg'])
})

it('reads CSV only through its bounded internal path and refuses links or traversal', async () => {
  const { root, files } = await fixture()
  await writeFile(join(root, 'figs/data.csv'), 'name,value\nA,1\n')
  expect((await files.readTable('figs/data.csv')).bytes.toString()).toBe('name,value\nA,1\n')
  await expect(files.read('figs/data.csv')).rejects.toThrow()
  await symlink(join(root, 'figs/data.csv'), join(root, 'figs/link.csv'))
  for (const path of ['../outside.csv', 'figs/link.csv', '.secret.csv', 'figs/a.svg'])
    await expect(files.readTable(path)).rejects.toThrow()
  expect(await files.list()).toEqual(['figs/a.svg'])
})
it('CLI-009: writes exact bytes atomically only at the read revision, then refuses stale saves', async () => {
  const { root, files } = await fixture()
  const original = await files.read('deck.koma')
  const next = Buffer.from('\uFEFF[title: Saved]\r\n')
  await files.writeDocument(next, original.revision)
  expect(await readFile(join(root, 'deck.koma'))).toEqual(next)
  await expect(files.writeDocument(Buffer.from('stale'), original.revision)).rejects.toThrow(
    'changed',
  )
  const current = await files.read('deck.koma')
  await writeFile(join(root, 'deck.koma'), 'external')
  await expect(files.writeDocument(Buffer.from('local'), current.revision)).rejects.toThrow(
    'changed',
  )
  expect(await readFile(join(root, 'deck.koma'), 'utf8')).toBe('external')
})
it('CLI-009: creates assets exclusively and cannot overwrite a source, resource or existing asset', async () => {
  const { root, files } = await fixture()
  await files.createAsset('assets/new.svg', Buffer.from('<svg>new</svg>'))
  expect(await readFile(join(root, 'assets/new.svg'), 'utf8')).toBe('<svg>new</svg>')
  for (const path of [
    'assets/new.svg',
    'deck.koma',
    'figs/a.svg',
    'assets/../escape.svg',
    'assets/script.js',
  ])
    await expect(files.createAsset(path, Buffer.from('wrong'))).rejects.toThrow()
  expect(await readFile(join(root, 'figs/a.svg'), 'utf8')).toBe('<svg/>')
})

it('AST-001: writes new pictures into a folder the deck already has, never making another', async () => {
  const { root, files } = await fixture()
  await files.createAsset('figs/new.svg', Buffer.from('<svg>new</svg>'))
  expect(await readFile(join(root, 'figs/new.svg'), 'utf8')).toBe('<svg>new</svg>')
  for (const path of ['figs/new.svg', 'figs/a.svg', 'missing/new.svg', 'figs/script.js', 'new.svg'])
    await expect(files.createAsset(path, Buffer.from('wrong'))).rejects.toThrow()
  expect(await readFile(join(root, 'figs/a.svg'), 'utf8')).toBe('<svg/>')
  await expect(readFile(join(root, 'missing/new.svg'))).rejects.toThrow()
})

it('CLI-009: preserves original PDF bytes on read and exclusive assets creation within the document root', async () => {
  const { root, files } = await fixture()
  const bytes = Buffer.from([37, 80, 68, 70, 45, 49, 46, 55, 10, 255, 0])
  await writeFile(join(root, 'figs/original.pdf'), bytes)
  expect((await files.read('figs/original.pdf')).bytes).toEqual(bytes)
  expect(await files.list()).toContain('figs/original.pdf')
  await files.createAsset('assets/imported.pdf', bytes)
  expect((await files.read('assets/imported.pdf')).bytes).toEqual(bytes)
  await symlink(join(root, 'figs/original.pdf'), join(root, 'assets/link.pdf'))
  for (const path of [
    'assets/imported.pdf',
    'assets/link.pdf',
    'figs/original.pdf',
    'assets/../outside.pdf',
    'assets/code.js',
  ])
    await expect(files.createAsset(path, Buffer.from('wrong'))).rejects.toThrow()
  expect(await readFile(join(root, 'figs/original.pdf'))).toEqual(bytes)
  expect(await readFile(join(root, 'assets/imported.pdf'))).toEqual(bytes)
})

it('refreshes image snapshots by metadata and rejects unsafe paths without writing the source', async () => {
  const { root, files } = await fixture()
  const first = await files.readImage('figs/a.svg', '')
  expect(first.bytes?.toString()).toBe('<svg/>')
  const unchanged = await files.readImage('figs/a.svg', first.stamp)
  expect(unchanged.bytes).toBeUndefined()
  const before = await stat(join(root, 'figs/a.svg'))
  await writeFile(join(root, 'figs/a.svg'), '<SVG/>')
  // Equal length and a restored mtime must not hide a replacement.
  await utimes(join(root, 'figs/a.svg'), before.atime, before.mtime)
  const changed = await files.readImage('figs/a.svg', first.stamp)
  expect(changed.bytes?.toString()).toBe('<SVG/>')
  await symlink(join(root, 'figs/a.svg'), join(root, 'figs/link.svg'))
  for (const name of ['../outside.svg', 'figs/link.svg', 'deck.koma', 'figs/no.csv'])
    await expect(files.readImage(name, '')).rejects.toThrow()
  expect(await readFile(join(root, 'deck.koma'), 'utf8')).toBe('\uFEFF[title: 仮の結果]\r\n')
})

it('creates selected tables exclusively, reuses equal bytes, and rejects malformed data', async () => {
  const { root, files } = await fixture()
  const first = Buffer.from('name,value\nA,1\n')
  expect(await files.createTableAsset('Results.csv', first)).toBe('assets/Results.csv')
  expect(await files.createTableAsset('results.csv', first)).toBe('assets/Results.csv')
  const next = Buffer.from('name,value\nB,2\n')
  expect(await files.createTableAsset('results.csv', next)).toBe('assets/results-2.csv')
  expect(await readFile(join(root, 'assets/Results.csv'))).toEqual(first)
  expect(await readFile(join(root, 'assets/results-2.csv'))).toEqual(next)
  await expect(files.createTableAsset('bad.csv', Buffer.from('a\n"bad'))).rejects.toThrow()
  await expect(files.createTableAsset('script.js', Buffer.from('alert(1)'))).rejects.toThrow()
  await symlink(join(root, 'assets/Results.csv'), join(root, 'assets/link.csv'))
  expect(await files.createTableAsset('link.csv', first)).toBe('assets/link-2.csv')
  expect((await files.read('deck.koma')).bytes.toString()).toBe('\uFEFF[title: 仮の結果]\r\n')
})

it.each(['timestamp', 'same-size-hash'] as const)(
  'IO-003 CLI-009: refuses an external %s change at the adopted revision',
  async (kind) => {
    const { root, files } = await fixture()
    const path = join(root, 'deck.koma')
    const original = await files.read('deck.koma')
    const before = await stat(path)
    if (kind === 'timestamp') await utimes(path, before.atime, new Date(before.mtimeMs + 1000))
    else {
      await writeFile(path, original.bytes.toString().replace('結果', '資料'))
      await utimes(path, before.atime, before.mtime)
    }
    const external = await readFile(path)
    await expect(
      files.writeDocument(Buffer.from('[title: Local]\n'), original.revision),
    ).rejects.toThrow('changed')
    expect(await readFile(path)).toEqual(external)
  },
)

it('FP-019: Edit Theme writes its copy only into a new themes/<name>/ folder, never over a file', async () => {
  const { root, files } = await fixture()
  const theme = (text: string) => ({ path: 'theme.koma', bytes: Buffer.from(text) })
  const logo = { path: 'images/logo.svg', bytes: Buffer.from('<svg>logo</svg>') }
  const first = await files.createThemeCopy('My Theme', [theme('first'), logo])
  expect(first).toEqual({
    folder: 'themes/my-theme',
    reference: './themes/my-theme/theme.koma',
  })
  expect(await readFile(join(root, 'themes/my-theme/theme.koma'), 'utf8')).toBe('first')
  expect(await readFile(join(root, 'themes/my-theme/images/logo.svg'), 'utf8')).toBe(
    '<svg>logo</svg>',
  )
  // An existing folder is never written into, even an empty one made by someone else.
  await mkdir(join(root, 'themes/my-theme-2'))
  expect((await files.createThemeCopy('My Theme', [theme('second')])).folder).toBe(
    'themes/my-theme-3',
  )
  expect(await readFile(join(root, 'themes/my-theme/theme.koma'), 'utf8')).toBe('first')
  expect(await readdir(join(root, 'themes/my-theme-2'))).toEqual([])
  // A name cannot leave themes/: the server makes the folder name, not the request.
  expect((await files.createThemeCopy('../../outside', [theme('x')])).folder).toBe('themes/outside')
  const before = (await readdir(root)).sort()
  for (const copy of [
    [],
    [logo],
    [theme('x'), { path: '../escape.svg', bytes: Buffer.from('x') }],
    [theme('x'), { path: '/etc/escape.svg', bytes: Buffer.from('x') }],
    [theme('x'), { path: '.hidden/a.svg', bytes: Buffer.from('x') }],
    [theme('x'), { path: 'node_modules/a.svg', bytes: Buffer.from('x') }],
    [theme('x'), { path: 'a\\b.svg', bytes: Buffer.from('x') }],
    [theme('x'), { path: 'script.js', bytes: Buffer.from('x') }],
    [theme('x'), { path: 'other.koma', bytes: Buffer.from('x') }],
    [theme('x'), { path: 'Theme.koma', bytes: Buffer.from('x') }],
    [theme('x'), logo, { path: 'IMAGES/LOGO.svg', bytes: Buffer.from('x') }],
    [{ path: 'theme.koma', bytes: Buffer.from([0xff, 0xfe]) }],
  ])
    await expect(files.createThemeCopy('rejected', copy)).rejects.toThrow()
  // A rejected copy makes no folder at all.
  expect((await readdir(root)).sort()).toEqual(before)
  expect(await readdir(join(root, 'themes'))).not.toContain('rejected')
  expect(await readFile(join(root, 'deck.koma'), 'utf8')).toBe('﻿[title: 仮の結果]\r\n')
})

it('FP-019: Edit Theme follows no symbolic link out of the deck folder', async () => {
  const { root, files } = await fixture()
  const outside = await mkdtemp(join(tmpdir(), 'koma-outside-'))
  roots.push(outside)
  await symlink(outside, join(root, 'themes'))
  await expect(
    files.createThemeCopy('linked', [{ path: 'theme.koma', bytes: Buffer.from('x') }]),
  ).rejects.toThrow()
  expect(await readdir(outside)).toEqual([])
  await rm(join(root, 'themes'))
  await mkdir(join(root, 'themes'))
  await symlink(outside, join(root, 'themes/linked'))
  await expect(
    files.createThemeCopy('linked', [{ path: 'theme.koma', bytes: Buffer.from('x') }]),
  ).rejects.toThrow()
  expect(await readdir(outside)).toEqual([])
  expect(await readdir(join(root, 'themes'))).toEqual(['linked'])
})
