import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { writeCliFile } from './disk-write'
import { type Env, run } from './koma'
import { packageLocalDocument } from './package'

const roots: string[] = []
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
})
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'koma-output-'))
  roots.push(root)
  const input = join(root, 'deck.koma')
  const asset = join(root, 'plot.svg')
  await writeFile(input, '\ufeff[title: Fictional]\r\n[figure src=plot.svg: ]\r\n')
  await writeFile(asset, '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>')
  const env: Env = {
    read: readFileSync,
    exists: existsSync,
    write: writeCliFile,
    stdout: () => {},
    stderr: () => {},
    makeFolder: () => {},
    packageDeck: (file, text, version) => packageLocalDocument(file, text, version, ''),
    exportDeck: async (job) =>
      job.to === 'png'
        ? { pictures: [{ page: 1, png: new Uint8Array([1, 2, 3]) }], count: 1 }
        : { bytes: new Uint8Array([4, 5, 6]) },
  }
  return { root, input, asset, env }
}
it.each(['komadoc', 'html', 'pdf', 'pptx', 'png', 'new'] as const)(
  'CLI-002 CLI-007 SLD-014: %s never replaces an output created after its existence check',
  async (kind) => {
    const f = await fixture()
    let out = join(f.root, `copy.${kind === 'new' ? 'koma' : kind}`)
    if (kind === 'png') {
      await mkdir(join(f.root, 'pages'))
      out = join(f.root, 'pages/deck-1.png')
    }
    const originals = await Promise.all(
      [f.input, f.asset].map(async (path) => hash(await readFile(path))),
    )
    f.env.write = (path, bytes, ...options) => {
      expect(path).toBe(out)
      writeFileSync(path, 'foreign output', { flag: 'wx' })
      writeCliFile(path, bytes, ...options)
    }
    const args =
      kind === 'new'
        ? ['new', out]
        : kind === 'png'
          ? ['export', f.input, '--to', 'png', '-o', join(f.root, 'pages')]
          : kind === 'komadoc'
            ? ['pack', f.input, '-o', out]
            : ['export', f.input, '-o', out]
    expect(await run(args, f.env)).toBe(2)
    expect(await readFile(out, 'utf8')).toBe('foreign output')
    expect(
      await Promise.all([f.input, f.asset].map(async (path) => hash(await readFile(path)))),
    ).toEqual(originals)
    expect((await readdir(f.root)).filter((name) => name.endsWith('.tmp'))).toEqual([])
  },
)
it('CLI-007: exclusive publication keeps existing files, directories and dangling symlinks', async () => {
  const f = await fixture()
  const directory = join(f.root, 'directory')
  const pointer = join(f.root, 'pointer')
  await mkdir(directory)
  await symlink(join(f.root, 'missing'), pointer)
  const original = await readFile(f.input)
  for (const path of [f.input, directory, pointer])
    expect(() => writeCliFile(path, new Uint8Array([9]), { flag: 'wx' })).toThrow()
  expect(await readFile(f.input)).toEqual(original)
  expect((await readdir(f.root)).filter((name) => name.endsWith('.tmp'))).toEqual([])
})
it('CLI-007: successful creation and explicit force retain exact bytes without temporary files', async () => {
  const f = await fixture()
  const path = join(f.root, 'copy.bin')
  const bytes = new Uint8Array([0, 1, 255])
  writeCliFile(path, bytes, { flag: 'wx' })
  expect(await readFile(path)).toEqual(Buffer.from(bytes))
  writeCliFile(path, new Uint8Array([9]), { flag: 'w' })
  expect(await readFile(path)).toEqual(Buffer.from([9]))
  expect((await readdir(f.root)).filter((name) => name.endsWith('.tmp'))).toEqual([])
})

it('SLD-014: cancelled collection leaves originals, existing copies and directory entries unchanged', async () => {
  const f = await fixture()
  const out = join(f.root, 'cancelled.komadoc')
  const other = join(f.root, 'existing.komadoc')
  await writeFile(other, 'existing')
  const paths = [f.input, f.asset, other]
  const before = await Promise.all(paths.map(async (path) => hash(await readFile(path))))
  const names = (await readdir(f.root)).sort()
  f.env.packageDeck = async () => {
    throw Object.assign(Error('cancelled'), { name: 'AbortError' })
  }
  expect(await run(['pack', f.input, '-o', out], f.env)).toBe(1)
  expect(await Promise.all(paths.map(async (path) => hash(await readFile(path))))).toEqual(before)
  expect((await readdir(f.root)).sort()).toEqual(names)
})
it('CLI-006: a late conflict in a PNG batch preserves both the completed page and foreign output', async () => {
  const f = await fixture()
  const pages = join(f.root, 'pages')
  await mkdir(pages)
  const first = join(pages, 'deck-1.png'),
    second = join(pages, 'deck-2.png')
  f.env.exportDeck = async () => ({
    pictures: [
      { page: 1, png: new Uint8Array([1]) },
      { page: 2, png: new Uint8Array([2]) },
    ],
    count: 2,
  })
  f.env.write = (path, bytes, options) => {
    if (path === second) writeFileSync(path, 'foreign', { flag: 'wx' })
    writeCliFile(path, bytes, options)
  }
  expect(await run(['export', f.input, '--to', 'png', '-o', pages], f.env)).toBe(2)
  expect(await readFile(first)).toEqual(Buffer.from([1]))
  expect(await readFile(second, 'utf8')).toBe('foreign')
  expect((await readdir(pages)).sort()).toEqual(['deck-1.png', 'deck-2.png'])
})
