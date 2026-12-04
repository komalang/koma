// HTML exports keep theme animations, isolated per page with style boundaries escaped.
import { readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import JSZip from 'jszip'
import { chromium } from 'playwright'
import { createServer, type ViteDevServer } from 'vite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loaded } from '../../../../tests/unit/time-limit'
import { cliAt, source, themeFolder, themeSource } from './browser-theme.test-util'

// Browser integration is opt-in; ordinary unit tests need no listening socket or browser.
describe.runIf(process.env.KOMA_BROWSER_TEST === '1')('headless folder themes', () => {
  let server: ViteDevServer
  let root: string
  let origin: string
  let file: string
  beforeAll(async () => {
    ;({ root, file } = await themeFolder())
    server = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' })
    await server.listen()
    const address = server.httpServer?.address()
    if (!address || typeof address === 'string') throw new Error('No test server')
    origin = `http://127.0.0.1:${address.port}`
  }, loaded(30_000))
  afterAll(async () => {
    await server?.close()
    if (root) await rm(root, { recursive: true, force: true })
  })

  const cli = (args: string[]) => cliAt(origin, args)

  it('CLI HTML supports built-in themes with variable animation names', {
    timeout: loaded(60_000),
  }, async () => {
    const builtin =
      '===\ntheme: default\ncss: |\n  page {--motion:pulse 1ms forwards}\n  @keyframes pulse{to{opacity:.3}}\n  title{animation:var(--motion)}\n===\n[title: Built in]\n'
    await writeFile(file, builtin)
    try {
      const html = await cli(['export', file, '-o', join(root, 'builtin.html'), '--json'])
      expect(html.code, JSON.stringify(html.output)).toBe(0)
      const browser = await chromium.launch()
      try {
        const page = await browser.newPage()
        await page.setContent(new TextDecoder().decode(html.written[0]))
        await page.waitForFunction(() => {
          const title = document.querySelector('.slide [data-tag="title"]')
          return title && getComputedStyle(title).opacity === '0.3'
        })
      } finally {
        await browser.close()
      }
      expect(await readFile(file, 'utf8')).toBe(builtin)
    } finally {
      await writeFile(file, source)
    }
  })

  it('CLI exports a theme.koma with its own variable animation', {
    timeout: loaded(60_000),
  }, async () => {
    const path = join(root, 'theme/theme.koma')
    const own = themeSource
      .replace('color: #123456;', 'color: #123456; --motion:pulse 1ms forwards;')
      .replace(
        '\n===\n\n+++\n\n---\nlayout:',
        '\n  @keyframes pulse {to{opacity:.3}}\n  title {animation:var(--motion)}\n===\n\n+++\n\n---\nlayout:',
      )
    await writeFile(path, own)
    try {
      const html = await cli(['export', path, '-o', join(root, 'own.html'), '--json'])
      expect(html.code, JSON.stringify(html.output)).toBe(0)
      const browser = await chromium.launch()
      try {
        const page = await browser.newPage()
        await page.setContent(new TextDecoder().decode(html.written[0]))
        await page.waitForFunction(() => {
          const title = document.querySelector('.slide [data-tag="title"]')
          return title && getComputedStyle(title).opacity === '0.3'
        })
      } finally {
        await browser.close()
      }
      for (const format of ['pdf', 'pptx']) {
        const output = await cli(['export', path, '-o', join(root, `own.${format}`), '--json'])
        expect(output.code, JSON.stringify(output.output)).toBe(0)
        expect(output.output.findings).toContainEqual(
          expect.objectContaining({ code: 'animation-static' }),
        )
        expect(output.written[0]?.length).toBeGreaterThan(100)
      }
      expect(await readFile(path, 'utf8')).toBe(own)
    } finally {
      await writeFile(path, themeSource)
    }
  })

  it('CLI HTML isolates validated animations and escapes style boundaries', {
    timeout: loaded(60_000),
  }, async () => {
    const animated = themeSource
      .replace('color: #123456;', 'color: #123456; --motion:pulse 1ms forwards;')
      .replace(
        '\n===\n\n+++\n\n---\nlayout:',
        '\n  title {animation:var(--motion)!important}\n  @keyframes pulse {to{opacity:.2;content:"</StYlE><script>window.__cssInjection=1</script>"}}\n===\n\n+++\n\n---\nlayout:',
      )
    const animatedDeck = source.replace(
      'theme: ./theme/theme.koma\n===',
      'theme: ./theme/theme.koma\ncss: |\n  title {animation:none}\n  @keyframes pulse{to{opacity:.4}}\n===',
    )
    await writeFile(join(root, 'theme/theme.koma'), animated)
    await writeFile(file, animatedDeck)
    try {
      const exported = await cli(['export', file, '-o', join(root, 'animated.html'), '--json'])
      expect(exported.code, JSON.stringify(exported.output)).toBe(0)
      const markup = new TextDecoder().decode(exported.written[0])
      expect(markup).not.toContain('</StYlE><script>')
      const browser = await chromium.launch()
      try {
        const page = await browser.newPage()
        await page.setContent(markup)
        await page.waitForFunction(() => {
          const title = document.querySelector('.slide [data-tag="title"]')
          return title && getComputedStyle(title).opacity === '0.4'
        })
        expect(
          await page.evaluate(
            () => (window as unknown as { __cssInjection?: number }).__cssInjection,
          ),
        ).toBeUndefined()
      } finally {
        await browser.close()
      }
      const pdf = await cli(['export', file, '-o', join(root, 'animated.pdf'), '--json'])
      expect(pdf.code, JSON.stringify(pdf.output)).toBe(0)
      expect(pdf.output.findings).toContainEqual(
        expect.objectContaining({ code: 'animation-static' }),
      )
      expect([...(pdf.written[0]?.slice(0, 4) ?? [])]).toEqual([37, 80, 68, 70])
      const png = await cli([
        'export',
        file,
        '--to',
        'png',
        '-o',
        join(root, 'animated-png'),
        '--json',
      ])
      expect(png.code, JSON.stringify(png.output)).toBe(0)
      expect(png.output.findings).toContainEqual(
        expect.objectContaining({ code: 'animation-static' }),
      )
      const pptx = await cli(['export', file, '-o', join(root, 'animated.pptx'), '--json'])
      expect(pptx.code, JSON.stringify(pptx.output)).toBe(0)
      expect(pptx.output.findings).toContainEqual(
        expect.objectContaining({ code: 'animation-static' }),
      )
      const zip = await JSZip.loadAsync(pptx.written[0] ?? [])
      const slideXml = await zip.file('ppt/slides/slide1.xml')?.async('string')
      expect(slideXml).toContain('Sample')
      await writeFile(
        join(root, 'theme/theme.koma'),
        animated.replace('animation:var(--motion)!important', 'animation:none!important'),
      )
      const baseline = await cli([
        'export',
        file,
        '--to',
        'png',
        '-o',
        join(root, 'animated-baseline'),
        '--json',
      ])
      expect(baseline.code, JSON.stringify(baseline.output)).toBe(0)
      expect(Buffer.from(png.written[0] ?? []).equals(Buffer.from(baseline.written[0] ?? []))).toBe(
        true,
      )
      const baselinePdf = await cli(['export', file, '-o', join(root, 'baseline.pdf'), '--json'])
      expect(baselinePdf.code, JSON.stringify(baselinePdf.output)).toBe(0)
      const baselinePptx = await cli(['export', file, '-o', join(root, 'baseline.pptx'), '--json'])
      expect(baselinePptx.code, JSON.stringify(baselinePptx.output)).toBe(0)
      const baselineZip = await JSZip.loadAsync(baselinePptx.written[0] ?? [])
      expect(await baselineZip.file('ppt/slides/slide1.xml')?.async('string')).toBe(slideXml)
      expect(await readFile(file, 'utf8')).toBe(animatedDeck)
    } finally {
      await writeFile(join(root, 'theme/theme.koma'), themeSource)
      await writeFile(file, source)
    }
  })
})
