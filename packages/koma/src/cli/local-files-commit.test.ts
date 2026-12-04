import { mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { localFiles } from './local-files'

const injection = vi.hoisted(() => ({ phase: '', target: '' }))
vi.mock('node:fs/promises', async (load) => {
  const fs = await load<typeof import('node:fs/promises')>()
  return {
    ...fs,
    open: async (...args: Parameters<typeof fs.open>) => {
      const stage = String(args[0]).includes('/.koma-')
      if (stage && injection.phase === 'create')
        throw Object.assign(Error('Injected permission failure'), { code: 'EACCES' })
      const file = await fs.open(...args)
      if (stage) {
        if (injection.phase === 'write')
          file.writeFile = async () => {
            throw Error('Injected write failure')
          }
        if (injection.phase === 'sync')
          file.sync = async () => {
            throw Error('Injected sync failure')
          }
        if (injection.phase === 'close') {
          const close = file.close.bind(file)
          file.close = async () => {
            await close()
            throw Error('Injected close failure')
          }
        }
      }
      return file
    },
    rename: async (...args: Parameters<typeof fs.rename>) => {
      if (String(args[1]) === injection.target) {
        if (injection.phase === 'rename') throw Error('Injected rename failure')
        // The last check already finished: this intentionally exercises the accepted limit.
        if (injection.phase === 'window')
          await fs.writeFile(injection.target, '[title: Invisible outside]\n')
      }
      await fs.rename(...args)
      if (String(args[1]) === injection.target && injection.phase === 'readback')
        await fs.writeFile(injection.target, '[title: Visible after rename]\n')
    },
  }
})
const roots: string[] = []
afterEach(async () => {
  injection.phase = ''
  injection.target = ''
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
})
async function fixture() {
  // The rename target is the resolved path, so resolve a symlinked temp dir (macOS /var).
  const root = await realpath(await mkdtemp(join(tmpdir(), 'koma-commit-')))
  roots.push(root)
  const path = join(root, 'deck.koma')
  await writeFile(path, '[title: Original]\n')
  const files = await localFiles(path)
  const before = await files.read('deck.koma')
  injection.target = path
  return { root, path, files, before }
}

it.each(['create', 'write', 'sync', 'close', 'rename'] as const)(
  'IO-003 SRC-009 CLI-009: %s failure leaves the original intact',
  async (phase) => {
    const { root, path, files, before } = await fixture()
    injection.phase = phase
    await expect(
      files.writeDocument(Buffer.from('[title: Local]\n'), before.revision),
    ).rejects.toThrow('Injected')
    expect(await readFile(path)).toEqual(before.bytes)
    expect(await readdir(root)).toEqual(['deck.koma'])
  },
)

it('IO-003 SRC-009 CLI-009: readback mismatch rejects success and does not roll back an outside version', async () => {
  const { root, path, files, before } = await fixture()
  injection.phase = 'readback'
  await expect(
    files.writeDocument(Buffer.from('[title: Local]\n'), before.revision),
  ).rejects.toThrow('changed after saving')
  expect(await readFile(path, 'utf8')).toBe('[title: Visible after rename]\n')
  expect(await readdir(root)).toEqual(['deck.koma'])
})

it('IO-003 CLI-009: an outside write after the last check can be lost in the accepted rename window', async () => {
  const { path, files, before } = await fixture()
  injection.phase = 'window'
  const local = Buffer.from('[title: Local]\n')
  const revision = await files.writeDocument(local, before.revision)
  expect(await readFile(path)).toEqual(local)
  expect((await files.read('deck.koma')).revision).toBe(revision)
})
