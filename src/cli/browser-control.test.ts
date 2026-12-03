import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'

const launched: Record<string, unknown>[] = []
const close = vi.fn(async () => {})
let opened: () => void = () => {}
vi.mock('playwright', () => ({
  chromium: {
    launch: async (options: Record<string, unknown>) => {
      launched.push(options)
      return {
        close,
        // The page never loads, as a page still loading when Ctrl+C comes.
        newPage: () =>
          new Promise((_, reject) => {
            opened = () => reject(new Error('closed'))
          }),
      }
    },
  },
}))

afterEach(() => {
  launched.length = 0
  close.mockClear()
})

it('CLI-009, NAT-002: a session drawing a PDF keeps Ctrl+C to itself, and stopping closes the browser', async () => {
  const { exportInBrowser } = await import('./browser')
  const root = await mkdtemp(join(tmpdir(), 'koma-control-'))
  await writeFile(join(root, 'deck.koma'), '[title: Fictional]\n')
  const control = new AbortController()
  try {
    const drawing = exportInBrowser(
      { file: join(root, 'deck.koma'), text: '[title: Fictional]\n', to: 'pdf' },
      { dist: root },
      { signal: control.signal, ownSignals: true },
    ).catch((error: unknown) => error)
    await vi.waitFor(() => expect(launched).toHaveLength(1))
    expect(launched[0]).toMatchObject({
      handleSIGINT: false,
      handleSIGTERM: false,
      handleSIGHUP: false,
    })
    control.abort()
    await vi.waitFor(() => expect(close).toHaveBeenCalled())
    opened()
    expect(await drawing).toBeInstanceOf(Error)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('CLI-007: koma export leaves Ctrl+C to Playwright, as before', async () => {
  const { exportInBrowser } = await import('./browser')
  const root = await mkdtemp(join(tmpdir(), 'koma-control-'))
  await writeFile(join(root, 'deck.koma'), '[title: Fictional]\n')
  try {
    const drawing = exportInBrowser(
      { file: join(root, 'deck.koma'), text: '[title: Fictional]\n', to: 'pdf' },
      { dist: root },
    ).catch((error: unknown) => error)
    await vi.waitFor(() => expect(launched).toHaveLength(1))
    expect(launched[0]).not.toHaveProperty('handleSIGINT')
    opened()
    await drawing
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
