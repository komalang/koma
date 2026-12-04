// Folder themes checked, refused and exported in a real browser (THM-009, CLI-007, CLI-008).
import { mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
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

  it('THM-009, LANG-011: a theme that still declares text styles is reported and nothing is exported', {
    timeout: loaded(60_000),
  }, async () => {
    // Text styles were retired: `textStyles` is an unknown setting and `@text-style` an
    // unsupported rule, both reported and never applied, so the theme is not used to draw.
    const deckFile = join(root, 'inline.koma')
    const inlineTheme = join(root, 'inline-theme')
    const text =
      '===\ntheme: ./inline-theme/theme.koma\n===\n[main: Before <span class="warning">word</span> after]\n'
    const theme =
      '===\ntitle: Lab\ntextStyles: {warning: Warning}\ncss: |\n  @text-style warning {color: #a52a2a; font-weight: 700}\n===\n'
    await mkdir(inlineTheme)
    await writeFile(deckFile, text)
    await writeFile(join(inlineTheme, 'theme.koma'), theme)
    for (const format of ['html', 'pdf', 'pptx'] as const) {
      const result = await cli(['export', deckFile, '-o', join(root, `inline.${format}`), '--json'])
      expect(result.code, JSON.stringify(result.output)).toBe(1)
      expect(result.output.reason).toBe('incomplete')
      expect(result.written).toEqual([])
      const detail = result.output.findings
        .filter((finding: { code: string }) => finding.code === 'theme-folder')
        .map((finding: { detail: string }) => finding.detail)
        .join('\n')
      expect(detail).toContain('unknown-setting')
      expect(detail).toContain('@text-style is not supported')
    }
    expect(await readFile(deckFile, 'utf8')).toBe(text)
    expect(await readFile(join(inlineTheme, 'theme.koma'), 'utf8')).toBe(theme)
  })

  it('THM-005, CLI-008: check --layout says a left-out theme rule at its line and keeps the theme tags', {
    timeout: loaded(60_000),
  }, async () => {
    const deckFile = join(root, 'left-out.koma')
    const folder = join(root, 'left-out-theme')
    const text =
      '===\ntheme: ./left-out-theme\n===\n\n+++\n\n[title: Fictional]\n[main:\n  [lab-note: A fictional note]\n]\n'
    const theme =
      '===\ntitle: Lab\ntags:\n  lab-note: {extends: box}\ncss: |\n  lab-note { color: #123456; }\n  lab-note:hover { color: #aa0000; }\n===\n\n+++\n\n---\nlayout: plain\n---\n\n[title x=5% y=5% w=90% h=10%:\n  Example\n]\n[main x=5% y=20% w=90% h=70%:\n  Body\n]\n'
    await mkdir(folder)
    await writeFile(deckFile, text)
    await writeFile(join(folder, 'theme.koma'), theme)
    const checked = await cli(['check', deckFile, '--layout', '--json'])
    expect(checked.code, JSON.stringify(checked.output)).toBe(1)
    const codes = checked.output.findings.map((finding: { code: string }) => finding.code)
    expect(codes).not.toContain('unknown-tag')
    expect(codes).not.toContain('theme-folder')
    expect(checked.output.findings).toContainEqual({
      level: 'warning',
      code: 'theme-css',
      line: 2,
      detail: 'left-out-theme/theme.koma:7: Unsupported Koma selector: lab-note:hover',
    })
  })

  it('CLI-007, CLI-008: JSON check, render and export share declarative folder layouts', {
    timeout: loaded(60_000),
  }, async () => {
    const themeBefore = await Promise.all(
      ['theme.koma', 'paper.svg'].map((name) => readFile(join(root, 'theme', name))),
    )
    const checked = await cli(['check', file, '--layout', '--json'])
    const rendered = await cli([
      'export',
      file,
      '--to',
      'png',
      '-o',
      join(root, 'pictures'),
      '--json',
    ])
    expect(rendered.code).toBe(0)
    expect([...(rendered.written[0]?.slice(0, 4) ?? [])]).toEqual([137, 80, 78, 71])
    const exported = await cli(['export', file, '-o', join(root, 'talk.html'), '--json'])
    expect(exported.code).toBe(0)
    const html = new TextDecoder().decode(exported.written[0])
    expect(html).toContain('A custom slot')
    expect(html).not.toContain('Example title')
    expect(html).not.toContain('Example body')
    expect(html).toContain('folder-theme')
    expect(html).toContain('18, 52, 86')
    const pptx = await cli(['export', file, '-o', join(root, 'talk.pptx'), '--json'])
    expect(pptx.code, JSON.stringify(pptx.output)).toBe(0)
    const zip = await JSZip.loadAsync(pptx.written[0] as Uint8Array)
    expect(await zip.file('ppt/slides/slide1.xml')?.async('string')).toContain('A custom slot')
    expect(await readFile(file, 'utf8')).toBe(source)
    expect(
      await Promise.all(
        ['theme.koma', 'paper.svg'].map((name) => readFile(join(root, 'theme', name))),
      ),
    ).toEqual(themeBefore)
    expect(checked.code, JSON.stringify(checked.output)).toBe(0)
    expect(checked.output.findings).toEqual([])
  })

  it('CLI-007, THM-002: refuses missing and invalid themes as structured diagnostics; a layouts/ folder is not read', {
    timeout: loaded(60_000),
  }, async () => {
    const json = JSON.stringify({ name: 'Legacy metadata' })
    await writeFile(join(root, 'theme/theme.css'), '.slide { color: #123456; }')
    await writeFile(join(root, 'theme/theme.json'), json)
    const legacySource = source.replace('./theme/theme.koma', './theme')
    await rm(join(root, 'theme/theme.koma'))
    const absent = await exportInBrowser({ file, text: source, to: 'layout' }, { url: origin })
    expect(absent).toMatchObject({ problems: [{ code: 'theme-folder' }] })
    expect(absent).not.toHaveProperty('findings')
    try {
      await writeFile(join(root, 'theme/theme.json'), '{broken')
      const invalid = await exportInBrowser(
        { file, text: legacySource, to: 'pptx' },
        { url: origin },
      )
      expect(invalid).toMatchObject({
        problems: [
          { code: 'theme-folder', detail: expect.stringContaining('theme.json cannot be read') },
        ],
      })
      await writeFile(join(root, 'theme/theme.json'), json)
      await mkdir(join(root, 'theme/layouts'))
      await writeFile(
        join(root, 'theme/layouts/pair.html'),
        '<div data-slot="title"></div><div data-slot="lab-one"></div>',
      )
      const decorated = await exportInBrowser(
        { file, text: legacySource, to: 'pptx' },
        { url: origin },
      )
      // The theme's layouts/ is not read (THM-002): it neither refuses nor adds to the export.
      expect(JSON.stringify(decorated)).not.toContain('theme-folder')
      expect(JSON.stringify(decorated)).not.toContain('layouts/')
      await rm(join(root, 'theme/layouts'), { recursive: true })
      await rm(join(root, 'theme/theme.css'))
      const missing = await exportInBrowser(
        { file, text: legacySource, to: 'html' },
        { url: origin },
      )
      expect(missing).toMatchObject({
        problems: [
          { code: 'theme-folder', detail: expect.stringContaining('theme.css is missing') },
        ],
      })
      await writeFile(join(root, 'other.css'), '.slide {}')
      await symlink(join(root, 'other.css'), join(root, 'theme/theme.css'))
      const linked = await exportInBrowser(
        { file, text: legacySource, to: 'html' },
        { url: origin },
      )
      expect(linked).toMatchObject({
        problems: [
          { code: 'theme-folder', detail: expect.stringContaining('theme.css is missing') },
        ],
      })
      expect(await readFile(file, 'utf8')).toBe(source)
    } finally {
      await rm(join(root, 'theme/theme.css'), { force: true })
      await rm(join(root, 'theme/theme.json'), { force: true })
      await writeFile(join(root, 'theme/theme.koma'), themeSource)
    }
  })

  it('CLI-007: a theme document uses its own CSS and only approved local assets', {
    timeout: loaded(60_000),
  }, async () => {
    const themeFile = join(root, 'theme/theme.koma')
    const themed = themeSource.replace(
      'page { color: #123456; }',
      'page { color: #123456; background-image: url(paper.svg); }',
    )
    await writeFile(themeFile, themed)
    try {
      const checked = await cli(['check', themeFile, '--layout', '--json'])
      expect(checked.code, JSON.stringify(checked.output)).toBe(0)
      const exported = await cli(['export', themeFile, '-o', join(root, 'theme.html'), '--json'])
      expect(exported.code, JSON.stringify(exported.output)).toBe(0)
      const html = new TextDecoder().decode(exported.written[0])
      expect(html).toContain('data:image/svg+xml;base64,')
      expect(html).toContain('Example body')
      expect(await readFile(themeFile, 'utf8')).toBe(themed)
      await expect(
        exportInBrowser({ file: themeFile, text: themeSource, to: 'html' }, { url: origin }),
      ).rejects.toThrow('changed while preparing export')
    } finally {
      await writeFile(themeFile, themeSource)
    }
  })

  it('CLI-008: checks theme.koma itself with its own definitions and preserves validation problems', {
    timeout: loaded(60_000),
  }, async () => {
    const themeFile = join(root, 'theme/theme.koma')
    const checked = await cli(['check', themeFile, '--layout', '--json'])
    expect(checked.code, JSON.stringify(checked.output)).toBe(0)
    expect(checked.output.findings).toEqual([])
    const browser = await chromium.launch()
    try {
      const page = await browser.newPage()
      await page.goto(`${origin}/export.html`)
      await page.waitForFunction(() => !!window.komaExport)
      const html = await page.evaluate(
        (text) => window.komaExport?.html({ text, name: 'theme.koma', base: location.origin }),
        themeSource,
      )
      await page.setContent(html ?? '')
      const frame = await page
        .locator('[data-slot="lab-one"], [data-name="lab-one"]')
        .first()
        .evaluate((element) => {
          const box = element.getBoundingClientRect()
          const slide = element.closest('.slide')?.getBoundingClientRect()
          return slide
            ? [
                (box.x - slide.x) / slide.width,
                (box.y - slide.y) / slide.height,
                box.width / slide.width,
                box.height / slide.height,
              ]
            : []
        })
      for (const [index, expected] of [0.05, 0.25, 0.4, 0.6].entries())
        expect(frame[index]).toBeCloseTo(expected, 2)
    } finally {
      await browser.close()
    }
    await mkdir(join(root, 'theme/private'))
    const privateBytes = Buffer.from([255, 254, 253])
    await writeFile(join(root, 'theme/private/theme.koma'), privateBytes)
    try {
      for (const [invalid, diagnostic] of [
        [
          `${themeSource}
+++
---
layout: pair
---
[title x=5% y=5% w=90% h=10%: Duplicate]
`,
          'duplicate layout',
        ],
        [themeSource.replace('w=40%', 'w=invalid'), 'frame lab-one x, y, w and h need valid'],
        [
          themeSource.replace(
            'title: Sample theme',
            'title: Sample theme\ntheme: ./private/theme.koma',
          ),
          'theme inheritance is not supported',
        ],
      ]) {
        await writeFile(themeFile, invalid ?? '')
        const result = await exportInBrowser(
          { file: themeFile, text: invalid ?? '', to: 'layout' },
          { url: origin },
        )
        expect(result).toMatchObject({
          problems: [{ code: 'theme-folder', detail: expect.stringContaining(diagnostic ?? '') }],
        })
        expect(result).not.toHaveProperty('findings')
        expect(await readFile(themeFile, 'utf8')).toBe(invalid)
      }
      expect(await readFile(join(root, 'theme/private/theme.koma'))).toEqual(privateBytes)
    } finally {
      await writeFile(themeFile, themeSource)
    }
  })
})
