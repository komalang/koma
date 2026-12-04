import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { exportInBrowser } from './browser'

// The browser starts while the deck is read (CLI-007). When the export stops before drawing, the
// launch is waited for and that browser closed, and what the export says is kept as it is.
const launch = vi.hoisted(() => vi.fn())
vi.mock('playwright', () => ({ chromium: { launch } }))

let root = ''
let file = ''
const text = '===\ntitle: Sample\ntheme: ./theme/custom.koma\n===\n+++\n[title: Sample]\n'
beforeEach(async () => {
  launch.mockReset()
  root = await mkdtemp(join(tmpdir(), 'koma-browser-close-'))
  file = join(root, 'talk.koma')
  // A theme document not named theme.koma is refused before anything is drawn.
  await writeFile(file, text)
  await mkdir(join(root, 'theme'))
  await writeFile(join(root, 'theme/custom.koma'), '+++\n')
})
afterEach(() => rm(root, { recursive: true, force: true }))

const refused = {
  problems: [{ code: 'theme-folder', detail: expect.stringContaining('theme.koma') }],
}

it('CLI-007: a launch still under way when the export stops is waited for and closed', async () => {
  const close = vi.fn(async () => {})
  let started = (_: unknown) => {}
  launch.mockReturnValue(new Promise((resolve) => (started = resolve)))
  const exporting = exportInBrowser({ file, text, to: 'pdf' }, { dist: root })
  await vi.waitFor(() => expect(launch).toHaveBeenCalledTimes(1))
  let settled = false
  void exporting.then(() => {
    settled = true
  })
  await new Promise((resolve) => setTimeout(resolve, 20))
  // The export waits for the browser it started rather than leaving it running.
  expect(settled).toBe(false)
  started({ close, newPage: () => new Promise(() => {}) })
  expect(await exporting).toMatchObject(refused)
  expect(close).toHaveBeenCalledTimes(1)
})

it('CLI-007: a launch that failed, or a close that failed, does not change what the export says', async () => {
  launch.mockRejectedValueOnce(new Error('no browser here'))
  expect(await exportInBrowser({ file, text, to: 'pdf' }, { dist: root })).toMatchObject(refused)
  launch.mockResolvedValueOnce({
    close: async () => {
      throw new Error('already gone')
    },
    newPage: () => new Promise(() => {}),
  })
  expect(await exportInBrowser({ file, text, to: 'pdf' }, { dist: root })).toMatchObject(refused)
})

it('CLI-007: a deck that cannot be read never starts a browser', async () => {
  await expect(
    exportInBrowser({ file: join(root, 'missing.koma'), text, to: 'pdf' }, { dist: root }),
  ).rejects.toThrow()
  expect(launch).not.toHaveBeenCalled()
})
