import { mkdir, mkdtemp, rm, symlink, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Route } from 'playwright'
import { afterEach, expect, it, vi } from 'vitest'
import { MAX_ASSET_BYTES } from '../io/public/document-assets'
import { exportInBrowser } from './browser'

const state = vi.hoisted(() => ({
  handler: undefined as undefined | ((route: Route) => Promise<unknown>),
  roles: undefined as unknown,
}))
vi.mock('playwright', () => ({
  chromium: {
    launch: async () => ({
      newPage: async () => ({
        route: async (_pattern: string, handler: typeof state.handler) => {
          state.handler = handler
        },
        addInitScript: async (_script: unknown, roles: unknown) => {
          state.roles = roles
        },
        goto: async () => {},
        waitForFunction: async () => {},
        evaluate: async () => [],
      }),
      close: async () => {},
    }),
  },
}))
let root = ''
afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true })
})

it('CLI-007: routes only bounded presentation resources and blocks other origins and methods', async () => {
  root = await mkdtemp(join(tmpdir(), 'koma-export-route-'))
  const source = '===\ntitle: Sample\n===\n+++\n[title: Sample]\n'
  const file = join(root, 'talk.koma')
  await writeFile(file, source)
  await mkdir(join(root, 'assets'))
  await writeFile(join(root, 'assets/picture.svg'), '<svg/>')
  await writeFile(join(root, 'private.txt'), 'excluded')
  await writeFile(join(root, 'private.json'), '{}')
  await symlink(join(root, 'private.json'), join(root, 'assets/link.json'))
  await writeFile(join(root, 'assets/large.png'), '')
  await truncate(join(root, 'assets/large.png'), MAX_ASSET_BYTES + 1)
  expect(await exportInBrowser({ file, text: source, to: 'layout' }, { dist: root })).toEqual({
    problems: [],
    findings: [],
  })
  async function request(path: string, method = 'GET') {
    const fulfill = vi.fn(),
      abort = vi.fn()
    await state.handler?.({
      request: () => ({ url: () => path, method: () => method }),
      fulfill,
      abort,
    } as unknown as Route)
    return { fulfill, abort }
  }
  const valid = await request('https://koma.invalid/.koma-doc/assets/picture.svg')
  expect(valid.fulfill).toHaveBeenCalledWith({
    body: Buffer.from('<svg/>'),
    contentType: 'image/svg+xml',
  })
  const originalPdf = Buffer.from('%PDF-fictional-original')
  const changedPdf = Buffer.from('%PDF-fictional-external')
  await writeFile(join(root, 'assets/plot.pdf'), originalPdf)
  const firstPdf = await request('https://koma.invalid/.koma-doc/assets/plot.pdf')
  expect(firstPdf.fulfill).toHaveBeenCalledWith({
    body: originalPdf,
    contentType: 'application/pdf',
  })
  await writeFile(join(root, 'assets/plot.pdf'), changedPdf)
  const nextPdf = await request('https://koma.invalid/.koma-doc/assets/plot.pdf')
  expect(nextPdf.fulfill).toHaveBeenCalledWith({
    body: originalPdf,
    contentType: 'application/pdf',
  })
  for (const path of [
    'talk.koma',
    'theme/theme.koma',
    'private.txt',
    'assets/link.json',
    'assets/large.png',
    'assets/missing.png',
    '%2e%2e%2fprivate.json',
    '%2ehidden.json',
    'bad%ZZ.png',
  ]) {
    const denied = await request(`https://koma.invalid/.koma-doc/${path}`)
    expect(denied.fulfill).toHaveBeenCalledWith({ status: 404 })
  }
  expect((await request('https://outside.invalid/picture.svg')).abort).toHaveBeenCalled()
  expect(
    (await request('https://koma.invalid/.koma-doc/private.json', 'POST')).abort,
  ).toHaveBeenCalled()
})

it('THM-013: koma serves and asks for only the text faces it carries', async () => {
  root = await mkdtemp(join(tmpdir(), 'koma-font-route-'))
  const file = join(root, 'talk.koma')
  await writeFile(file, '[title: Fictional]\n')
  await mkdir(join(root, 'fonts/cjk'), { recursive: true })
  await writeFile(join(root, 'fonts/cjk/sans-400.woff2'), 'sans')
  await writeFile(join(root, 'fonts/cjk/serif-400.woff2'), 'serif')
  await exportInBrowser({ file, text: '[title: Fictional]\n', to: 'layout' }, { dist: root })
  // The page is told which faces to install before its scripts run.
  expect(state.roles).toEqual(['sans', 'mono'])
  async function request(path: string) {
    const fulfill = vi.fn()
    await state.handler?.({
      request: () => ({ url: () => `https://koma.invalid/${path}`, method: () => 'GET' }),
      fulfill,
      abort: vi.fn(),
    } as unknown as Route)
    return fulfill
  }
  expect(await request('fonts/cjk/sans-400.woff2')).toHaveBeenCalledWith(
    expect.objectContaining({ body: Buffer.from('sans') }),
  )
  // The serif face stays with KomaDocs, even when the built app has the file.
  expect(await request('fonts/cjk/serif-400.woff2')).toHaveBeenCalledWith({ status: 404 })
})

it('serves only captured package bytes and never falls back to a neighboring file', async () => {
  root = await mkdtemp(join(tmpdir(), 'koma-package-route-'))
  await mkdir(join(root, 'assets'))
  await writeFile(join(root, 'assets/secret.svg'), '<svg id="outside"/>')
  const file = join(root, 'deck.komadoc')
  const source = '[title: Fictional]\n'
  await exportInBrowser(
    {
      file,
      text: source,
      to: 'layout',
      packageAssets: [{ path: 'assets/inside.svg', bytes: new TextEncoder().encode('<svg/>') }],
    },
    { dist: root },
  )
  async function request(path: string) {
    const fulfill = vi.fn()
    await state.handler?.({
      request: () => ({ url: () => `https://koma.invalid/.koma-doc/${path}`, method: () => 'GET' }),
      fulfill,
      abort: vi.fn(),
    } as unknown as Route)
    return fulfill
  }
  expect(await request('assets/inside.svg')).toHaveBeenCalledWith({
    body: Buffer.from('<svg/>'),
    contentType: 'image/svg+xml',
  })
  expect(await request('assets/secret.svg')).toHaveBeenCalledWith({ status: 404 })
})
