import { expect, it, vi } from 'vitest'
import { type Env, run } from './koma'

const SOURCE = '[title: Visible]\nRAW_MARKER\n[main:\nExplicit body.\n]\n'
const ORIGINAL = `\uFEFF${SOURCE.replaceAll('\n', '\r\n')}`
function fixture(text = ORIGINAL) {
  const disk = new Map<string, Uint8Array>([['input.koma', new TextEncoder().encode(text)]])
  const stdout: string[] = [],
    stderr: string[] = []
  const exportDeck = vi.fn(async (job: { to: string }) =>
    job.to === 'png'
      ? { pictures: [{ page: 1, png: new Uint8Array([1, 2, 3]) }], count: 1 }
      : { bytes: new Uint8Array([4, 5, 6]) },
  )
  const env: Env = {
    read: (path) => {
      const bytes = disk.get(path)
      if (!bytes) throw new Error('Missing fixture')
      return bytes
    },
    exists: (path) => disk.has(path),
    write: (path, bytes) => {
      disk.set(path, bytes)
    },
    makeFolder: () => {},
    stdout: (value) => {
      stdout.push(value)
    },
    stderr: (value) => {
      stderr.push(value)
    },
    exportDeck,
  }
  return { env, disk, stdout, stderr, exportDeck }
}
for (const command of ['convert --to png', 'export'] as const) {
  for (const json of [false, true]) {
    it(`CLI-006, CLI-007, LANG-008: ${command} draws bare text as a box, with nothing to say in ${json ? 'JSON' : 'text'} output`, async () => {
      const f = fixture()
      const args =
        command === 'convert --to png'
          ? ['export', 'input.koma', '--to', 'png', '-o', 'shots']
          : ['export', 'input.koma', '-o', 'out.html']
      expect(await run([...args, ...(json ? ['--json'] : [])], f.env)).toBe(0)
      expect(f.exportDeck).toHaveBeenCalledOnce()
      expect(f.disk.has(command === 'convert --to png' ? 'shots/input-1.png' : 'out.html')).toBe(
        true,
      )
      expect(f.disk.get('input.koma')).toEqual(new TextEncoder().encode(ORIGINAL))
      expect(f.stderr.join('')).toBe('')
      if (json) expect(JSON.parse(f.stdout.join('')).findings).toEqual([])
      else expect(f.stdout).toEqual([])
    })
  }
}
it('CLI-003, LANG-008: check says bare text next to frame tags may overlap them, without its words', async () => {
  const f = fixture()
  expect(await run(['check', 'input.koma', '--json'], f.env)).toBe(1)
  expect(JSON.parse(f.stdout.join('')).findings).toContainEqual(
    expect.objectContaining({ code: 'flow-over-slots', level: 'warning', line: 2 }),
  )
  expect(f.stdout.join('')).not.toContain('RAW_MARKER')
})
it('CLI-007, LANG-004: existing fatal unresolved content still blocks export before writing', async () => {
  const f = fixture('[title: Visible]\n"""\nRAW_MARKER\n')
  expect(await run(['export', 'input.koma', '-o', 'out.html', '--json'], f.env)).toBe(1)
  expect(f.exportDeck).not.toHaveBeenCalled()
  expect(f.disk.has('out.html')).toBe(false)
  expect(f.stderr.join('')).not.toContain('RAW_MARKER')
})
