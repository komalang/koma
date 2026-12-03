import { expect, it, vi } from 'vitest'
import { type Env, run } from './koma'

const SOURCE = '[title: Visible]\nRAW_MARKER\n[main:\nExplicit body.\n]\n'
function fixture() {
  const bytes = new TextEncoder().encode(SOURCE)
  const disk = new Map<string, Uint8Array>([['input.koma', bytes]])
  const stdout: string[] = [],
    stderr: string[] = []
  const exportDeck = vi.fn(async () => ({
    bytes: new Uint8Array([4, 5, 6]),
  }))
  const env: Env = {
    read: (path) => {
      const found = disk.get(path)
      if (!found) throw new Error('Missing fixture')
      return found
    },
    exists: (path) => disk.has(path),
    write: (path, written) => {
      disk.set(path, written)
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
  return { env, disk, stdout, stderr, exportDeck, bytes }
}

it('CLI-010, LANG-008: check sees bare text as flow and leaves the source intact', async () => {
  const f = fixture()
  expect(await run(['check', 'input.koma', '--json'], f.env)).toBe(1)
  const { findings } = JSON.parse(f.stdout.join(''))
  const codes = findings.map((finding: { code: string }) => finding.code)
  expect(codes).toContain('flow-over-slots')
  expect(codes).not.toContain('unplaced-content')
  expect(f.disk.get('input.koma')).toBe(f.bytes)
})

it('CLI-007, LANG-008: convert sends the original source to the renderer', async () => {
  const f = fixture()
  expect(await run(['export', 'input.koma', '-o', 'out.html', '--json'], f.env)).toBe(0)
  expect(f.exportDeck).toHaveBeenCalledWith(
    expect.objectContaining({ file: 'input.koma', text: SOURCE, to: 'html' }),
  )
  expect(f.disk.has('out.html')).toBe(true)
  expect(f.disk.get('input.koma')).toBe(f.bytes)
})

for (const command of ['check', 'export'] as const) {
  for (const flag of ['--unplaced-text=hide', '--bare-text=hide']) {
    it(`CLI-001, LANG-008: ${command} rejects the retired flag ${flag}`, async () => {
      const f = fixture()
      const args = command === 'export' ? ['-o', 'out.html'] : ['--write']
      expect(await run([command, 'input.koma', ...args, flag], f.env)).toBe(2)
      expect(f.stderr.join('')).toContain(flag.split('=')[0])
      expect(f.disk.has('out.html')).toBe(false)
      expect(f.disk.get('input.koma')).toBe(f.bytes)
      expect(f.exportDeck).not.toHaveBeenCalled()
    })
  }
}

it('CLI-001: help omits the retired bare-text controls', async () => {
  for (const args of [['--help'], ['check', '--help'], ['export', '--help']]) {
    const f = fixture()
    expect(await run(args, f.env)).toBe(0)
    expect(f.stdout.join('')).not.toMatch(/--unplaced-text|--bare-text/)
  }
})
