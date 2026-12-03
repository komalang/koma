import * as fs from 'node:fs'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { writeCliFile } from './disk-write'
import { type Env, run } from './koma'

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>()
  return {
    ...actual,
    linkSync: vi.fn(actual.linkSync),
    fsyncSync: vi.fn(actual.fsyncSync),
    writeFileSync: vi.fn(actual.writeFileSync),
    unlinkSync: vi.fn(actual.unlinkSync),
    lstatSync: vi.fn(actual.lstatSync),
  }
})
const real = await vi.importActual<typeof import('node:fs')>('node:fs')
const roots: string[] = []
afterEach(async () => {
  vi.mocked(fs.linkSync).mockReset().mockImplementation(real.linkSync)
  vi.mocked(fs.writeFileSync).mockReset().mockImplementation(real.writeFileSync)
  vi.mocked(fs.fsyncSync).mockReset().mockImplementation(real.fsyncSync)
  vi.mocked(fs.unlinkSync).mockReset().mockImplementation(real.unlinkSync)
  vi.mocked(fs.lstatSync).mockReset().mockImplementation(real.lstatSync)
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
})
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'koma-output-failure-'))
  roots.push(root)
  const original = join(root, 'original.koma')
  await writeFile(original, '[title: Original]\n')
  return {
    root,
    original,
    target: join(root, 'copy.komadoc'),
    bytes: new Uint8Array([0, 1, 2, 255]),
  }
}
it.each(['EXDEV', 'ENOTSUP', 'EPERM', 'ENOSYS'])(
  'CLI-007 SLD-014: unsupported hardlink %s fails without replacement fallback or staged debris',
  async (code) => {
    const f = await fixture()
    vi.mocked(fs.linkSync).mockImplementationOnce(() => {
      throw Object.assign(Error('no exclusive link'), { code })
    })
    expect(() => writeCliFile(f.target, f.bytes, { flag: 'wx' })).toThrow('no exclusive link')
    expect(await readdir(f.root)).toEqual(['original.koma'])
    expect(await readFile(f.original, 'utf8')).toBe('[title: Original]\n')
  },
)
it('CLI-007: a partially written stage is cleaned after write failure without publishing anything', async () => {
  const f = await fixture()
  vi.mocked(fs.writeFileSync).mockImplementationOnce((file) => {
    real.writeFileSync(file, new Uint8Array([0]))
    throw Error('partial write failed')
  })
  expect(() => writeCliFile(f.target, f.bytes, { flag: 'wx' })).toThrow('partial write failed')
  expect(await readdir(f.root)).toEqual(['original.koma'])
  expect(fs.linkSync).not.toHaveBeenCalled()
})
it('CLI-007: interruption before publication cleans the stage and preserves the destination', async () => {
  const f = await fixture()
  await writeFile(f.target, 'foreign')
  vi.mocked(fs.fsyncSync).mockImplementationOnce(() => {
    throw Object.assign(Error('interrupted'), { code: 'EINTR' })
  })
  expect(() => writeCliFile(f.target, f.bytes, { flag: 'wx' })).toThrow('interrupted')
  expect((await readdir(f.root)).sort()).toEqual(['copy.komadoc', 'original.koma'])
  expect(await readFile(f.target, 'utf8')).toBe('foreign')
  expect(fs.linkSync).not.toHaveBeenCalled()
})
it('CLI-007: cleanup failure does not erase successfully published bytes', async () => {
  const f = await fixture()
  vi.mocked(fs.unlinkSync).mockImplementationOnce(() => {
    throw Error('cleanup failed')
  })
  const result = writeCliFile(f.target, f.bytes, { flag: 'wx' })
  expect(result?.cleanupWarning.message).toBe('cleanup failed')
  expect(result?.cleanupWarning.temporaryPath).toMatch(/\.koma-.*\.tmp$/)
  expect(await readFile(f.target)).toEqual(Buffer.from(f.bytes))
  expect((await readdir(f.root)).filter((name) => name.endsWith('.tmp'))).toHaveLength(1)
})

it('CLI-007: cleanup failure does not replace the original pre-publication failure', async () => {
  const f = await fixture()
  await writeFile(f.target, 'foreign')
  const interrupted = Object.assign(Error('interrupted'), { code: 'EINTR' })
  vi.mocked(fs.fsyncSync).mockImplementationOnce(() => {
    throw interrupted
  })
  vi.mocked(fs.unlinkSync).mockImplementationOnce(() => {
    throw Error('cleanup failed')
  })
  expect(() => writeCliFile(f.target, f.bytes, { flag: 'wx' })).toThrow(interrupted)
  expect(await readFile(f.target, 'utf8')).toBe('foreign')
  expect(await readFile(f.original, 'utf8')).toBe('[title: Original]\n')
  expect(fs.linkSync).not.toHaveBeenCalled()
  expect((await readdir(f.root)).filter((name) => name.endsWith('.tmp'))).toHaveLength(1)
})

it('CLI-007: failed output verification is not success even if subsequent cleanup fails', async () => {
  const f = await fixture()
  vi.mocked(fs.linkSync).mockImplementationOnce((temporary, target) => {
    real.linkSync(temporary, target)
    real.unlinkSync(target)
    real.writeFileSync(target, 'foreign', { flag: 'wx' })
  })
  vi.mocked(fs.unlinkSync).mockImplementationOnce(() => {
    throw Error('cleanup failed')
  })
  expect(() => writeCliFile(f.target, f.bytes, { flag: 'wx' })).toThrow('did not match')
  expect(await readFile(f.target, 'utf8')).toBe('foreign')
  expect(await readFile(f.original, 'utf8')).toBe('[title: Original]\n')
  const stage = (await readdir(f.root)).find((name) => name.endsWith('.tmp'))
  expect(stage).toBeDefined()
  expect(await readFile(join(f.root, stage ?? ''))).toEqual(Buffer.from(f.bytes))
})

it('CLI-007: a cleanup inspection error after rename warns without claiming a stage still exists', async () => {
  const f = await fixture()
  await writeFile(f.target, 'previous output')
  vi.mocked(fs.lstatSync)
    .mockImplementationOnce(real.lstatSync)
    .mockImplementationOnce(() => {
      throw Object.assign(Error('cannot inspect cleanup'), { code: 'EACCES' })
    })
  const result = writeCliFile(f.target, f.bytes, { flag: 'w' })
  expect(result?.cleanupWarning.message).toBe('cannot inspect cleanup')
  expect(await readFile(f.target)).toEqual(Buffer.from(f.bytes))
  expect(await readFile(f.original, 'utf8')).toBe('[title: Original]\n')
  expect((await readdir(f.root)).filter((name) => name.endsWith('.tmp'))).toEqual([])
})

async function commandFixture() {
  const f = await fixture()
  const out: string[] = []
  const err: string[] = []
  const env: Env = {
    read: real.readFileSync,
    exists: real.existsSync,
    write: writeCliFile,
    stdout: (text) => void out.push(text),
    stderr: (text) => void err.push(text),
    makeFolder: (path) => void real.mkdirSync(path, { recursive: true }),
    packageDeck: async () => f.bytes,
    // Only prepared byte results are injected; no browser or drawing is used.
    exportDeck: async () => ({
      pictures: [
        { page: 1, png: new Uint8Array([1, 2]) },
        { page: 2, png: new Uint8Array([3, 4]) },
      ],
      count: 2,
    }),
  }
  return { ...f, newTarget: join(f.root, 'new.koma'), env, out, err }
}

it.each(['new', 'pack', 'export'] as const)(
  'CLI-001 CLI-007: %s reports success with a cleanup warning after publishing exact bytes',
  async (kind) => {
    const f = await commandFixture()
    vi.mocked(fs.unlinkSync).mockImplementationOnce(() => {
      throw Error('cleanup failed')
    })
    const folder = join(f.root, 'pages')
    const target = kind === 'new' ? f.newTarget : f.target
    const args =
      kind === 'new'
        ? ['new', target, '--json']
        : kind === 'pack'
          ? ['pack', f.original, '-o', f.target, '--json']
          : ['export', f.original, '--to', 'png', '-o', folder, '--json']
    expect(await run(args, f.env)).toBe(0)
    expect(f.out).toHaveLength(1)
    expect(JSON.parse(f.out[0] ?? '').reason).toBeUndefined()
    expect(f.err.join('')).toContain('warning: output-cleanup')
    expect(f.err.join('')).toContain('already written')
    expect(f.err.join('')).toContain('Do not repeat the write')
    expect(f.err.join('')).toContain('cleanup failed')
    if (kind === 'export') {
      expect(await readFile(join(folder, 'original-1.png'))).toEqual(Buffer.from([1, 2]))
      expect(await readFile(join(folder, 'original-2.png'))).toEqual(Buffer.from([3, 4]))
      expect((await readdir(folder)).filter((name) => name.endsWith('.tmp'))).toHaveLength(1)
    } else {
      const actual = await readFile(target)
      if (kind === 'pack') expect(actual).toEqual(Buffer.from(f.bytes))
      else expect(actual.length).toBeGreaterThan(0)
      const staged = (await readdir(f.root)).find((name) => name.endsWith('.tmp'))
      expect(staged).toBeDefined()
      expect(await readFile(join(f.root, staged ?? ''))).toEqual(actual)
    }
    expect(await readFile(f.original, 'utf8')).toBe('[title: Original]\n')
  },
)

it('CLI-002: a late competing output remains an exists failure even when cleanup also fails', async () => {
  const f = await commandFixture()
  f.env.write = (path, bytes, options) => {
    real.writeFileSync(path, 'foreign', { flag: 'wx' })
    return writeCliFile(path, bytes, options)
  }
  vi.mocked(fs.unlinkSync).mockImplementationOnce(() => {
    throw Error('cleanup failed')
  })
  expect(await run(['new', f.newTarget, '--json'], f.env)).toBe(2)
  expect(JSON.parse(f.out[0] ?? '').reason).toBe('exists')
  expect(f.err.join('')).not.toContain('already written')
  expect(await readFile(f.newTarget, 'utf8')).toBe('foreign')
  expect(await readFile(f.original, 'utf8')).toBe('[title: Original]\n')
})

it('CLI-002: normal publication succeeds without a cleanup warning or leftover stage', async () => {
  const f = await commandFixture()
  expect(await run(['new', f.newTarget, '--json'], f.env)).toBe(0)
  expect(f.out).toHaveLength(1)
  expect(f.err).toEqual([])
  expect((await readdir(f.root)).filter((name) => name.endsWith('.tmp'))).toEqual([])
  expect(await readFile(f.original, 'utf8')).toBe('[title: Original]\n')
})

it('CLI-006: a later batch conflict keeps the earlier published output and its cleanup warning', async () => {
  const f = await commandFixture()
  const folder = join(f.root, 'pages')
  const first = join(folder, 'original-1.png')
  const second = join(folder, 'original-2.png')
  f.env.write = (path, bytes, options) => {
    if (path === second) real.writeFileSync(path, 'foreign', { flag: 'wx' })
    return writeCliFile(path, bytes, options)
  }
  vi.mocked(fs.unlinkSync).mockImplementationOnce(() => {
    throw Error('cleanup failed')
  })
  expect(await run(['export', f.original, '--to', 'png', '-o', folder, '--json'], f.env)).toBe(2)
  expect(JSON.parse(f.out[0] ?? '').reason).toBe('exists')
  expect(f.err.join('')).toContain(`${first}: warning: output-cleanup`)
  expect(await readFile(first)).toEqual(Buffer.from([1, 2]))
  expect(await readFile(second, 'utf8')).toBe('foreign')
  expect(await readFile(f.original, 'utf8')).toBe('[title: Original]\n')
  expect((await readdir(folder)).filter((name) => name.endsWith('.tmp'))).toHaveLength(1)
})
it('CLI-007: a replaced temporary path is neither trusted as successful output nor deleted', async () => {
  const f = await fixture()
  const foreign = join(f.root, 'foreign.bin')
  await writeFile(foreign, 'foreign stage')
  let staged = ''
  vi.mocked(fs.linkSync).mockImplementationOnce((temporary, target) => {
    staged = String(temporary)
    real.renameSync(foreign, temporary)
    real.linkSync(temporary, target)
  })
  expect(() => writeCliFile(f.target, f.bytes, { flag: 'wx' })).toThrow('did not match')
  expect(await readFile(staged, 'utf8')).toBe('foreign stage')
  expect(await readFile(f.target, 'utf8')).toBe('foreign stage')
  expect(await readFile(f.original, 'utf8')).toBe('[title: Original]\n')
})
