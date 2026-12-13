// CSS effects and theme animation a static export cannot keep are reported (EXP-002).
import { readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import JSZip from 'jszip'
import { chromium } from 'playwright'
import { createServer, type ViteDevServer } from 'vite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loaded } from '../../../../tests/unit/time-limit'
import { exportInBrowser } from './browser'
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

  it('EXP-002: shared measurement refuses lost visible CSS effects without blocking hidden effects or images', {
    timeout: loaded(60_000),
  }, async () => {
    const browser = await chromium.launch()
    try {
      const page = await browser.newPage()
      await page.goto(`${origin}/export.html`)
      await page.addScriptTag({
        type: 'module',
        content: `
        import { assertPptxDecorations } from '/packages/koma/src/export/pptx/pptx-decoration.ts';
        import { measureSlides } from '/packages/koma/src/export/measure.ts';
        import { buildDeck } from '/packages/koma/src/core/model/deck.ts';
        window.pptxProbe = { assertPptxDecorations, measureSlides, buildDeck };
      `,
      })
      await page.waitForFunction(() => 'pptxProbe' in window)
      const results = await page.evaluate(async () => {
        const { assertPptxDecorations } = (
          window as unknown as {
            pptxProbe: { assertPptxDecorations(section: HTMLElement, page: number): void }
          }
        ).pptxProbe
        const cases = [
          [
            'background-image:url("data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22/%3E")',
            '',
            'background-image',
          ],
          ['background-image:linear-gradient(red,blue)', '', 'background-image'],
          ['box-shadow:0 0 4px black', '', 'box-shadow'],
          ['text-shadow:1px 1px black', '', 'text-shadow'],
          [
            'animation: fictional-motion 5s linear infinite',
            '<style>@keyframes fictional-motion {to {transform:translateX(60px)}}</style>',
            'CSS animation',
          ],
          [
            'animation: fictional-motion 0s',
            '<style>@keyframes fictional-motion {to {transform:translateX(60px)}}</style>',
            '',
          ],
          [
            'display:none;animation: fictional-motion 5s linear infinite',
            '<style>@keyframes fictional-motion {to {transform:translateX(60px)}}</style>',
            '',
          ],
          ['display:none;box-shadow:0 0 4px black', '', ''],
          ['visibility:hidden;text-shadow:1px 1px black', '', ''],
          ['opacity:0;background-image:linear-gradient(red,blue)', '', ''],
          [
            '',
            '<div style="opacity:0"><span style="text-shadow:1px 1px black">Hidden</span></div>',
            '',
          ],
          [
            '',
            '<img width="10" height="10" src="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22/%3E">',
            '',
          ],
          [
            '',
            '<style>#decoration-probe::before { content:""; display:block; width:10px; height:10px; box-shadow:0 0 4px black; }</style>',
            'box-shadow',
          ],
          [
            '',
            '<style>#decoration-probe::before { content:none; box-shadow:0 0 4px black; }</style>',
            '',
          ],
          // A see-through fill is carried with its alpha; a shadow behind one is not.
          [
            '',
            '<div class="koma" style="width:10px;height:10px;background-color:color-mix(in srgb, #2d287f 14%, transparent)"></div>',
            '',
          ],
          [
            '',
            '<div class="koma" style="width:10px;height:10px;background-color:rgba(45, 40, 127, 0.14);box-shadow:0 4px 16px rgba(0, 0, 0, 0.1)"></div>',
            'box-shadow',
          ],
        ]
        return cases.map(([css, content, expected]) => {
          const section = document.createElement('section')
          section.id = 'decoration-probe'
          section.style.cssText = `width:960px;height:540px;${css}`
          section.innerHTML = content ?? ''
          document.body.append(section)
          let message = ''
          try {
            assertPptxDecorations(section, 3)
          } catch (error) {
            message = String(error)
          }
          section.remove()
          return { expected, message }
        })
      })
      for (const { expected, message } of results) {
        if (expected) {
          expect(message).toContain('page 3')
          expect(message).toContain(expected)
        } else expect(message).toBe('')
      }
      const measured = await page.evaluate(async () => {
        const { measureSlides, buildDeck } = (
          window as unknown as {
            pptxProbe: {
              measureSlides(deck: unknown, options: object): Promise<unknown>
              buildDeck(source: string, previous: undefined, options: object): unknown
            }
          }
        ).pptxProbe
        const style = document.createElement('style')
        style.textContent = '.slide { background-image:linear-gradient(red,blue) !important; }'
        document.head.append(style)
        try {
          await measureSlides(buildDeck('[title: Sample]\n', undefined, { syntax: 'koma' }), {})
          return ''
        } catch (error) {
          return String(error)
        } finally {
          style.remove()
        }
      })
      expect(measured).toContain('PowerPoint cannot hold page 1: background-image')
    } finally {
      await browser.close()
    }
  })

  it('EXP-002: native theme decorations fail PPTX explicitly while HTML and PDF preserve them', {
    timeout: loaded(60_000),
  }, async () => {
    try {
      for (const [css, property] of [
        ['background-image:url(paper.svg)', 'background-image'],
        ['background-image:linear-gradient(red,blue)', 'background-image'],
        ['box-shadow:0 0 4px black', 'box-shadow'],
        ['text-shadow:1px 1px black', 'text-shadow'],
      ]) {
        await writeFile(
          join(root, 'theme/theme.koma'),
          themeSource.replace('color: #123456;', `${css};`),
        )
        const rejected = await cli(['export', file, '-o', join(root, 'decorated.pptx'), '--json'])
        // CLI-007: refused like a substitute look, with the page, what and the fix.
        expect(rejected.code).toBe(1)
        expect(rejected.written).toEqual([])
        expect(rejected.output.reason).toBe('incomplete')
        expect(rejected.output.findings).toEqual([
          {
            page: 1,
            code: 'pptx-limit',
            detail: expect.stringMatching(new RegExp(`^${property} on .+\\. Use HTML or PDF\\.$`)),
          },
        ])
        if (css?.startsWith('background-image:url')) {
          const html = await exportInBrowser({ file, text: source, to: 'html' }, { url: origin })
          expect('bytes' in html && new TextDecoder().decode(html.bytes)).toContain(
            'data:image/svg+xml;base64,',
          )
          const pdf = await exportInBrowser({ file, text: source, to: 'pdf' }, { url: origin })
          expect('bytes' in pdf && [...pdf.bytes.slice(0, 4)]).toEqual([37, 80, 68, 70])
        }
      }
      expect(await readFile(file, 'utf8')).toBe(source)
    } finally {
      await writeFile(join(root, 'theme/theme.koma'), themeSource)
    }
  })

  it('EXP-002: theme animation is kept in HTML and reported for static outputs', {
    timeout: loaded(60_000),
  }, async () => {
    const animated = themeSource
      .replace('color: #123456;', 'color: #123456; animation: fictional-motion 5s linear infinite;')
      .replace(
        '\n===\n\n+++\n\n---\nlayout:',
        '\n  @keyframes fictional-motion {to {transform:translateX(60px)}}\n===\n\n+++\n\n---\nlayout:',
      )
    await writeFile(join(root, 'theme/theme.koma'), animated)
    try {
      const html = await cli(['export', file, '-o', join(root, 'motion.html'), '--json'])
      expect(html.code, JSON.stringify(html.output)).toBe(0)
      expect(new TextDecoder().decode(html.written[0])).toContain('fictional-motion')
      expect(
        html.output.findings?.some(
          (finding: { code: string }) => finding.code === 'animation-static',
        ),
      ).toBe(false)
      const pdf = await cli(['export', file, '-o', join(root, 'motion.pdf'), '--json'])
      expect(pdf.code, JSON.stringify(pdf.output)).toBe(0)
      expect(pdf.output.findings).toContainEqual(
        expect.objectContaining({ code: 'animation-static' }),
      )
      expect([...(pdf.written[0]?.slice(0, 4) ?? [])]).toEqual([37, 80, 68, 70])
      const png = await cli(['export', file, '--to', 'png', '-o', join(root, 'pictures'), '--json'])
      expect(png.code, JSON.stringify(png.output)).toBe(0)
      expect(png.output.findings).toContainEqual(
        expect.objectContaining({ code: 'animation-static' }),
      )
      expect([...(png.written[0]?.slice(0, 4) ?? [])]).toEqual([137, 80, 78, 71])
      const pptx = await cli(['export', file, '-o', join(root, 'motion.pptx'), '--json'])
      expect(pptx.code, JSON.stringify(pptx.output)).toBe(0)
      expect(pptx.output.findings).toContainEqual(
        expect.objectContaining({ code: 'animation-static' }),
      )
      const zip = await JSZip.loadAsync(pptx.written[0] ?? [])
      expect(await zip.file('ppt/slides/slide1.xml')?.async('string')).toContain('Sample')
    } finally {
      await writeFile(join(root, 'theme/theme.koma'), themeSource)
    }
  })

  it('EXP-002: an animation-free external theme permits document keyframes isolated per page', {
    timeout: loaded(60_000),
  }, async () => {
    const withAnimation = source.replace(
      'theme: ./theme/theme.koma\n===',
      'theme: ./theme/theme.koma\ncss: |\n  @keyframes pulse{to{opacity:.5}}\n  title{animation:pulse 1ms forwards}\n===',
    )
    await writeFile(file, withAnimation)
    try {
      const html = await cli(['export', file, '-o', join(root, 'scoped.html'), '--json'])
      expect(html.code, JSON.stringify(html.output)).toBe(0)
      expect(new TextDecoder().decode(html.written[0])).toContain('@keyframes pulse')
      const pdf = await cli(['export', file, '-o', join(root, 'scoped.pdf'), '--json'])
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
        join(root, 'scoped-pictures'),
        '--json',
      ])
      expect(png.code, JSON.stringify(png.output)).toBe(0)
      expect(png.output.findings).toContainEqual(
        expect.objectContaining({ code: 'animation-static' }),
      )
      expect([...(png.written[0]?.slice(0, 4) ?? [])]).toEqual([137, 80, 78, 71])
      const pptx = await cli(['export', file, '-o', join(root, 'scoped.pptx'), '--json'])
      expect(pptx.code, JSON.stringify(pptx.output)).toBe(0)
      expect(pptx.output.findings).toContainEqual(
        expect.objectContaining({ code: 'animation-static' }),
      )
      const zip = await JSZip.loadAsync(pptx.written[0] ?? [])
      expect(await zip.file('ppt/slides/slide1.xml')?.async('string')).toContain('Sample')
      expect(await readFile(file, 'utf8')).toBe(withAnimation)
    } finally {
      await writeFile(file, source)
    }
  })
})
