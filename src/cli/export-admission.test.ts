import { expect, it, vi } from 'vitest'
import { exportInBrowser } from './browser'
import { type Env, run } from './koma'

// The export reaches a browser only by launching one; a refused document must never get there,
// so no open document in any browser can be touched.
const launch = vi.hoisted(() => vi.fn())
vi.mock('playwright', () => ({ chromium: { launch } }))

it('CLI-006, CLI-007, SRC-010: refused legacy export writes nothing and leaves the active document alone', async () => {
  const source = new TextEncoder().encode('# Legacy\r\n'),
    writes: string[] = [],
    errors: string[] = []
  const env: Env = {
    read: () => source,
    exists: (file) => file === 'old.md',
    write: (path) => {
      writes.push(path)
    },
    makeFolder: (path) => {
      writes.push(path)
    },
    stdout: () => undefined,
    stderr: (text) => {
      errors.push(text)
    },
    exportDeck: (job) => exportInBrowser(job, { url: 'http://localhost:5173' }),
  }
  for (const args of [
    ['export', 'old.md', '-o', 'out.html'],
    ['export', 'old.md', '--to', 'png', '-o', 'pictures'],
  ])
    expect(await run(args, env)).toBe(2)
  expect(errors.join('')).toContain('Only regular .koma or .komadoc documents can be opened')
  expect(writes).toEqual([])
  expect(new TextDecoder().decode(source)).toBe('# Legacy\r\n')
  expect(launch).not.toHaveBeenCalled()
})
