import type { Route } from 'playwright'
import { afterEach, expect, it, vi } from 'vitest'
import { createThemeSnapshot } from '../io/public/theme-snapshot'
import { exportInBrowser } from './browser'

const state = vi.hoisted(() => ({
  read: vi.fn(),
  readTheme: vi.fn(),
  paths: [] as string[],
  packageCalls: 0,
  afterValidation: undefined as undefined | (() => void),
  drawn: undefined as
    | undefined
    | { theme?: { text: [string, string][]; assets: [string, string][] } },
  handler: undefined as undefined | ((route: Route) => Promise<unknown>),
}))
vi.mock('./local-files', async (original) => ({
  ...(await original<typeof import('./local-files')>()),
  localFiles: async () => ({
    name: 'deck.koma',
    read: state.read,
    readTheme: state.readTheme,
    list: async () => state.paths,
  }),
}))
vi.mock('playwright', () => ({
  chromium: {
    launch: async () => ({
      newPage: async () => ({
        route: async (_pattern: string, handler: typeof state.handler) => {
          state.handler = handler
        },
        addInitScript: async () => {},
        goto: async () => {},
        waitForFunction: async () => {},
        evaluate: async (
          _function: unknown,
          input: {
            reference?: string
            files?: { path: string; bytes: number[] }[]
            theme?: { text: [string, string][]; assets: [string, string][] }
          },
        ) => {
          if (input.files) {
            state.packageCalls++
            if (state.packageCalls === 2) state.afterValidation?.()
            return input.files
          }
          if (!state.drawn) {
            state.drawn = input
            return []
          }
          return 'rendered'
        },
      }),
      close: async () => {},
    }),
  },
}))
afterEach(() => {
  state.read.mockReset()
  state.readTheme.mockReset()
  state.paths = []
  state.packageCalls = 0
  state.drawn = undefined
  state.afterValidation = undefined
  state.handler = undefined
})

const good =
  '===\ntitle: Good\n===\n+++\n===\nlayout: pair\n===\n[title x=5% y=5% w=90% h=10%: Example]\n'
const bad = good.replace('title: Good', 'title: Unverified')
async function fixture() {
  const snapshot = await createThemeSnapshot('./original/theme.koma', [
    { path: 'original/theme.koma', bytes: Buffer.from(good) },
    { path: 'original/font.woff2', bytes: Buffer.from('approved-font') },
  ])
  const prefix = snapshot.reference.slice(2).replace('theme.koma', '')
  state.paths = [`${prefix}font.woff2`]
  state.read.mockResolvedValue({ bytes: Buffer.from('approved-font'), version: 'resource' })
  state.readTheme.mockResolvedValue({ bytes: Buffer.from(good), version: 'theme' })
  return {
    snapshot,
    prefix,
    text: `===\ntitle: Deck\ntheme: ${snapshot.reference}
===
+++
[title: Real]
`,
  }
}

it.each([
  './Themes/koma-snapshot-abc/theme.koma',
  './themes/KOMA-SNAPSHOT-abc/theme.koma',
  './themes/koma-snapshot',
  './themes/koma-snapshot-abc/theme.koma?version=1',
  './%74hemes/koma-snapshot-abc/theme.koma',
])(
  'SLD-014: rejects reserved alias %s using the shared classifier before resource reads',
  async (reference) => {
    await fixture()
    const text = `===\ntitle: Deck\ntheme: ${reference}
===
+++
[title: Real]
`
    await expect(
      exportInBrowser({ file: 'deck.koma', text, to: 'html' }, { dist: '.' }),
    ).rejects.toThrow('Invalid theme snapshot reference')
    expect(state.readTheme).not.toHaveBeenCalled()
    expect(state.read).not.toHaveBeenCalled()
  },
)

it('SLD-014: does not normalize a reserved alias into a valid hash reference', async () => {
  const { snapshot } = await fixture()
  const reference = snapshot.reference.replace('./themes/', './themes//')
  const text = `===\ntitle: Deck\ntheme: ${reference}
===
+++
[title: Real]
`
  await expect(
    exportInBrowser({ file: 'deck.koma', text, to: 'html' }, { dist: '.' }),
  ).rejects.toThrow('Invalid theme snapshot reference')
  expect(state.readTheme).not.toHaveBeenCalled()
})

it('SLD-014: cannot validate a second theme read and render different first-read bytes', async () => {
  const { text } = await fixture()
  state.readTheme.mockResolvedValueOnce({ bytes: Buffer.from(bad), version: 'unverified' })
  await expect(
    exportInBrowser({ file: 'deck.koma', text, to: 'html' }, { dist: '.' }),
  ).rejects.toThrow('digest does not match')
  expect(state.drawn).toBeUndefined()
})

it('SLD-014: draws and serves the same approved bytes even if the disk changes after validation', async () => {
  const { text, prefix } = await fixture()
  state.afterValidation = () => {
    state.readTheme.mockResolvedValue({ bytes: Buffer.from(bad), version: 'changed' })
    state.read.mockResolvedValue({ bytes: Buffer.from('changed-font'), version: 'changed' })
  }
  await exportInBrowser({ file: 'deck.koma', text, to: 'html' }, { dist: '.' })
  expect(state.readTheme).toHaveBeenCalledTimes(1)
  expect(state.drawn?.theme?.text).toEqual([['theme.koma', good]])
  expect(state.drawn?.theme?.assets).toEqual([
    ['font.woff2', `data:font/woff2;base64,${Buffer.from('approved-font').toString('base64')}`],
  ])
  const fulfill = vi.fn()
  await state.handler?.({
    request: () => ({
      url: () => `https://koma.invalid/.koma-doc/${prefix}font.woff2`,
      method: () => 'GET',
    }),
    fulfill,
    abort: vi.fn(),
  } as unknown as Route)
  expect(fulfill).toHaveBeenCalledWith({
    body: Buffer.from('approved-font'),
    contentType: 'font/woff2',
  })
  for (const name of [
    `${prefix}unapproved.woff2`,
    `${prefix}FONT.woff2`,
    `${prefix.replace('themes/', 'Themes/')}font.woff2`,
  ]) {
    const denied = vi.fn()
    await state.handler?.({
      request: () => ({ url: () => `https://koma.invalid/.koma-doc/${name}`, method: () => 'GET' }),
      fulfill: denied,
      abort: vi.fn(),
    } as unknown as Route)
    expect(denied).toHaveBeenCalledWith({ status: 404 })
  }
  expect(state.read).toHaveBeenCalledTimes(1)
})
