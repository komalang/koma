import { existsSync, readFileSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer, type ViteDevServer } from 'vite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loaded } from '../../../../tests/unit/time-limit'
import { MAX_ASSET_BYTES } from '../io/public/document-assets'
import { exportInBrowser } from './browser'
import { type Env, run } from './koma'
import { freezeTheme } from './theme-snapshot'

// Actual dependency validation uses the same export page as Web/native; no user data is used.
describe.runIf(process.env.KOMA_BROWSER_TEST === '1')('explicit theme freeze', () => {
  let server: ViteDevServer, origin: string
  const roots: string[] = []
  beforeAll(async () => {
    server = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })
    await server.listen()
    const address = server.httpServer?.address()
    if (!address || typeof address === 'string') throw Error('No test server')
    origin = `http://127.0.0.1:${address.port}`
  }, loaded(30_000))
  afterAll(async () => {
    await server?.close()
    await Promise.all(roots.map((root) => rm(root, { recursive: true, force: true })))
  })
  const theme =
    '﻿===\r\ntitle: Fictional\r\ntags:\r\n  lab-one: {extends: box}\r\ncss: |\r\n  @font-face { font-family:Fixture;src:url(fonts/one.woff2) }\r\n  .slide { color:#123456; }\r\n===\r\n\r\n+++\r\n\r\n---\r\nlayout: pair\r\n---\r\n\r\n[title x=5% y=5% w=90% h=10%: Example]\r\n[lab-one x=5% y=25% w=40% h=60%:\r\n  ![Example](sample.svg)\r\n]\r\n'
  const source =
    '﻿===\r\ntitle: Fictional deck\r\ntheme: "./source/theme.koma" # keep\r\n===\r\n\r\n+++\r\n\r\n---\r\nlayout: pair\r\n---\r\n\r\n[title: Real]\r\n[lab-one: Real content]\r\n'
  async function fixture() {
    const root = await mkdtemp(join(tmpdir(), 'koma-freeze-browser-'))
    roots.push(root)
    await mkdir(join(root, 'source/fonts'), { recursive: true })
    await writeFile(join(root, 'deck.koma'), source)
    await writeFile(join(root, 'source/theme.koma'), theme)
    await writeFile(join(root, 'source/fonts/one.woff2'), Buffer.from([0, 255, 1]))
    await writeFile(
      join(root, 'source/sample.svg'),
      '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>',
    )
    await writeFile(join(root, 'source/unrelated.koma'), Buffer.from([255, 254]))
    await writeFile(join(root, 'source/unused.svg'), '')
    await truncate(join(root, 'source/unused.svg'), MAX_ASSET_BYTES + 1)
    return { root, file: join(root, 'deck.koma') }
  }
  async function cli(args: string[]) {
    let output = ''
    const env: Env = {
      read: readFileSync,
      exists: existsSync,
      write: () => {
        throw Error('Unexpected ordinary write')
      },
      makeFolder: () => {},
      stdout: (text) => {
        output += text
      },
      stderr: () => {},
      freezeTheme: (file, expected) => freezeTheme(file, { url: origin }, expected),
      exportDeck: (job) => exportInBrowser(job, { url: origin }),
    }
    const code = await run(args, env)
    return { code, body: JSON.parse(output) }
  }

  it('SLD-014: copies only the validated closure, reopens independently, and verifies every output', {
    timeout: loaded(60_000),
  }, async () => {
    const { root, file } = await fixture()
    const frozen = await cli(['theme', 'freeze', file, '--json'])
    expect(frozen.code, JSON.stringify(frozen.body)).toBe(0)
    expect(frozen.body.files).toBe(3)
    expect(frozen.body.reference).toMatch(/^\.\/themes\/koma-snapshot-[a-f0-9]{64}\/theme\.koma$/)
    expect(await readFile(file, 'utf8')).toBe(
      source.replace('"./source/theme.koma"', frozen.body.reference),
    )
    expect(await readFile(join(root, frozen.body.reference.slice(2)))).toEqual(Buffer.from(theme))
    expect(await readFile(join(root, 'source/theme.koma'))).toEqual(Buffer.from(theme))
    // Removing the original theme proves that reopen uses the copy rather than rediscovering it.
    await rm(join(root, 'source'), { recursive: true })
    const checked = await cli(['check', file, '--layout', '--json'])
    expect(checked.code, JSON.stringify(checked.body)).toBe(0)
    expect(checked.body.findings).toEqual([])
    const text = await readFile(file, 'utf8')
    for (const to of ['html', 'png', 'pptx'] as const) {
      const result = await exportInBrowser({ file, text, to }, { url: origin })
      expect('bytes' in result || 'pictures' in result).toBe(true)
    }
    const again = await cli(['theme', 'freeze', file, '--json'])
    expect(again.code, JSON.stringify(again.body)).toBe(0)
    expect(again.body.changed).toBe(false)
    const copiedFont = join(
      root,
      frozen.body.reference.slice(2).replace('theme.koma', 'fonts/one.woff2'),
    )
    await writeFile(copiedFont, 'tampered')
    for (const to of ['layout', 'html', 'png', 'pptx'] as const)
      await expect(exportInBrowser({ file, text, to }, { url: origin })).rejects.toThrow(
        'digest does not match',
      )
    expect(await readFile(file, 'utf8')).toBe(text)
  })

  it('SLD-014: missing and remote dependencies fail without changing source or creating a theme copy', {
    timeout: loaded(60_000),
  }, async () => {
    const { root, file } = await fixture()
    await rm(join(root, 'source/sample.svg'))
    const missing = await cli(['theme', 'freeze', file, '--json'])
    expect(missing.code).not.toBe(0)
    expect(await readFile(file, 'utf8')).toBe(source)
    expect(existsSync(join(root, 'themes'))).toBe(false)
    await writeFile(
      join(root, 'source/theme.koma'),
      theme.replace('fonts/one.woff2', 'https://outside.invalid/font.woff2'),
    )
    const external = await cli(['theme', 'freeze', file, '--json'])
    expect(external.code).not.toBe(0)
    expect(await readFile(file, 'utf8')).toBe(source)
    expect(existsSync(join(root, 'themes'))).toBe(false)
  })
})
