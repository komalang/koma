// Figures, Markdown tables and CSV survive real HTML, PDF and PowerPoint exports (CLI-007, TBL-001).
import { readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import JSZip from 'jszip'
import { createServer, type ViteDevServer } from 'vite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loaded } from '../../../../tests/unit/time-limit'
import { cliAt, source, themeFolder } from './browser-theme.test-util'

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

  it('CLI-007: a figure resource and caption survive real local HTML, PDF and PowerPoint exports', {
    timeout: loaded(60_000),
  }, async () => {
    // The standard form: the picture is an [image] inside the figure, its path quoted.
    const figure =
      '[figure x=10% y=15% w=60% h=70%:\n  [image src="result.svg" alt=Trend:]\n  Caption\n]\n'
    const image =
      '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="120"><rect width="240" height="120" fill="teal"/></svg>'
    await writeFile(file, figure)
    await writeFile(join(root, 'result.svg'), image)
    try {
      const checked = await cli(['check', file, '--layout', '--json'])
      expect(checked.code, JSON.stringify(checked.output)).toBe(0)
      const html = await cli(['export', file, '-o', join(root, 'figure.html'), '--json'])
      expect(html.code, JSON.stringify(html.output)).toBe(0)
      const markup = new TextDecoder().decode(html.written[0])
      expect(markup).toContain('Caption')
      expect(markup).toContain('data:image/svg+xml;base64,')
      const pdf = await cli(['export', file, '-o', join(root, 'figure.pdf'), '--json'])
      expect(pdf.code, JSON.stringify(pdf.output)).toBe(0)
      expect([...(pdf.written[0]?.slice(0, 4) ?? [])]).toEqual([37, 80, 68, 70])
      const pptx = await cli(['export', file, '-o', join(root, 'figure.pptx'), '--json'])
      expect(pptx.code, JSON.stringify(pptx.output)).toBe(0)
      const zip = await JSZip.loadAsync(pptx.written[0] as Uint8Array)
      expect(await zip.file('ppt/slides/slide1.xml')?.async('string')).toContain('Caption')
      expect(Object.keys(zip.files).some((path) => path.startsWith('ppt/media/'))).toBe(true)
      expect(await readFile(file, 'utf8')).toBe(figure)
      expect(await readFile(join(root, 'result.svg'), 'utf8')).toBe(image)
    } finally {
      await writeFile(file, source)
      await rm(join(root, 'result.svg'), { force: true })
    }
  })
  it('CLI-007, TBL-001: a Markdown table written in text survives HTML, PDF and PowerPoint exports', {
    timeout: loaded(60_000),
  }, async () => {
    const table =
      '[box x=10% y=15% w=80%:\n  Fictional measurements\n\n  | Name | Value |\n  | --- | --- |\n  | A | 3 |\n]\n'
    await writeFile(file, table)
    try {
      const checked = await cli(['check', file, '--layout', '--json'])
      expect(checked.code, JSON.stringify(checked.output)).toBe(0)
      for (const format of ['html', 'pdf', 'pptx'] as const) {
        const exported = await cli([
          'export',
          file,
          '-o',
          join(root, `inline-table.${format}`),
          '--json',
        ])
        expect(exported.code, JSON.stringify(exported.output)).toBe(0)
        const bytes = exported.written[0] as Uint8Array
        if (format === 'html') {
          const markup = new TextDecoder().decode(bytes)
          expect(markup).toContain('Fictional measurements')
          expect(markup).toMatch(/<table[ >]/)
          expect(markup).toContain('Name')
        } else if (format === 'pdf') {
          const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
          const loading = getDocument({ data: new Uint8Array(bytes), disableFontFace: true })
          try {
            const pdf = await loading.promise
            const content = await (await pdf.getPage(1)).getTextContent()
            const extracted = content.items.map((item) => ('str' in item ? item.str : '')).join(' ')
            expect(extracted).toContain('Fictional measurements')
            expect(extracted).toContain('Name')
          } finally {
            await loading.destroy()
          }
        } else {
          const zip = await JSZip.loadAsync(bytes)
          const xml = await zip.file('ppt/slides/slide1.xml')?.async('string')
          expect(xml).toContain('<a:tbl>')
          expect(xml).toContain('Fictional measurements')
          expect(xml).toContain('Name')
        }
      }
      expect(await readFile(file, 'utf8')).toBe(table)
    } finally {
      await writeFile(file, source)
    }
  })
  it('TBL-001, TBL-007: a Markdown table after two paragraphs inside a table element is reported and nothing is exported', {
    timeout: loaded(60_000),
  }, async () => {
    // One paragraph before a wrapped Markdown table is its caption (TBL-007); two are not, and the
    // table element is diagnosed as before.
    const table =
      '[table x=10% y=15% w=80%:\n  Fictional measurements\n\n  Second paragraph\n\n  | Name | Value |\n  | --- | --- |\n  | A | 3 |\n]\n'
    await writeFile(file, table)
    try {
      const checked = await cli(['check', file, '--layout', '--json'])
      expect(checked.code).toBe(1)
      expect(checked.output.findings).toEqual(
        expect.arrayContaining([expect.objectContaining({ code: 'table-resource' })]),
      )
      const exported = await cli(['export', file, '-o', join(root, 'retired.html'), '--json'])
      expect(exported.code).toBe(1)
      expect(exported.output.reason).toBe('incomplete')
      expect(exported.written).toEqual([])
      expect(await readFile(file, 'utf8')).toBe(table)
    } finally {
      await writeFile(file, source)
    }
  })
  it('CLI-007: a referenced CSV and caption survive HTML, PDF and PowerPoint exports', {
    timeout: loaded(60_000),
  }, async () => {
    const table = '[table x=10% y=15% w=80% h=65% src="results.csv":\n  Measured results\n]\n'
    const csv = 'name,value\n"A, B",3\n" 測定 ",4\n'
    await writeFile(file, table)
    await writeFile(join(root, 'results.csv'), csv)
    try {
      const checked = await cli(['check', file, '--layout', '--json'])
      expect(checked.code, JSON.stringify(checked.output)).toBe(0)
      for (const format of ['html', 'pdf', 'pptx'] as const) {
        const exported = await cli(['export', file, '-o', join(root, `table.${format}`), '--json'])
        expect(exported.code, JSON.stringify(exported.output)).toBe(0)
        const bytes = exported.written[0] as Uint8Array
        if (format === 'html') {
          const markup = new TextDecoder().decode(bytes)
          expect(markup).toContain('Measured results')
          expect(markup).toContain('A, B')
          expect(markup).toContain('<td> 測定 </td>')
          expect(markup).toContain('<th scope="col">name</th>')
        } else if (format === 'pdf') {
          expect([...bytes.slice(0, 4)]).toEqual([37, 80, 68, 70])
          const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
          const loading = getDocument({ data: new Uint8Array(bytes), disableFontFace: true })
          try {
            const pdf = await loading.promise
            const content = await (await pdf.getPage(1)).getTextContent()
            const extracted = content.items.map((item) => ('str' in item ? item.str : '')).join(' ')
            expect(extracted).toContain('Measured results')
            expect(extracted).toContain('A, B')
            expect(extracted).toContain('測定')
          } finally {
            await loading.destroy()
          }
        } else {
          const zip = await JSZip.loadAsync(bytes)
          const slide = await zip.file('ppt/slides/slide1.xml')?.async('string')
          expect(slide).toContain('Measured results')
          expect(slide).toContain('A, B')
          expect(slide).toContain(' 測定 ')
          expect(slide).toContain('<a:tbl>')
        }
      }
      expect(await readFile(file, 'utf8')).toBe(table)
      expect(await readFile(join(root, 'results.csv'), 'utf8')).toBe(csv)
      await writeFile(join(root, 'results.csv'), 'name,value\nOnly lab-one cell\n')
      const uneven = await cli(['check', file, '--layout', '--json'])
      expect(uneven.code).toBe(1)
      expect(uneven.output.findings).toEqual(
        expect.arrayContaining([expect.objectContaining({ code: 'csv-uneven' })]),
      )
      const unevenHtml = await cli(['export', file, '-o', join(root, 'uneven.html'), '--json'])
      expect(unevenHtml.code, JSON.stringify(unevenHtml.output)).toBe(0)
      expect(unevenHtml.output.findings).toEqual(
        expect.arrayContaining([expect.objectContaining({ code: 'csv-uneven' })]),
      )
      expect(new TextDecoder().decode(unevenHtml.written[0])).toContain('<td></td>')
      await rm(join(root, 'results.csv'))
      const missing = await cli(['export', file, '-o', join(root, 'missing.html'), '--json'])
      expect(missing.code).not.toBe(0)
      expect(missing.written).toEqual([])
    } finally {
      await writeFile(file, source)
      await rm(join(root, 'results.csv'), { force: true })
    }
  })
})
