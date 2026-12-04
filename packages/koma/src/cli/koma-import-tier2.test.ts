// koma import reads LaTeX Beamer, Reveal.js and remark pages and PDF through the same registry
// (CLI-020, IO-017, IO-018, IO-019).
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../core/lang/format'
import { readKomaDoc } from '../io/public/komadoc'
import { run } from './koma'
import { env } from './koma.test-util'

const CORPUS = fileURLToPath(new URL('../../../../tests/fixtures/import-tier2/', import.meta.url))
const read = (name: string) => readFileSync(`${CORPUS}${name}`, 'utf8')

async function importFile(name: string, text: string | Uint8Array, ...args: string[]) {
  const files = env({ [name]: text })
  const code = await run(['import', name, '--json', ...args], files.e)
  const result =
    code === 0 ? (JSON.parse(files.out()) as { from: string; source: string }) : undefined
  return { code, result, err: files.err(), input: files.disk.get(name) }
}

async function checkErrors(source: string) {
  const files = env({ 'deck.koma': source })
  await run(['check', 'deck.koma', '--json'], files.e)
  const { findings } = JSON.parse(files.out()) as { findings: { level: string; code: string }[] }
  return findings.filter((finding) => finding.level === 'error')
}

const EXPECTED: Record<string, string> = {
  'beamer-en.tex': 'beamer',
  'beamer-ja.tex': 'beamer',
  'reveal-en.html': 'reveal',
  'reveal-ja.html': 'reveal',
  'remark-en.html': 'remark',
  'remark-ja.html': 'remark',
}

describe('CLI-020: koma import reads Beamer, Reveal.js and remark', () => {
  it.each(Object.keys(EXPECTED).map((name) => [name]))(
    'CLI-020: %s is read by its importer, formatted, and has no error in koma check',
    async (name) => {
      const text = read(name)
      const { code, result, input } = await importFile(name, text)
      expect(code).toBe(0)
      expect(result?.from).toBe(EXPECTED[name])
      expect(new TextDecoder().decode(input)).toBe(text)
      const source = result?.source ?? ''
      expect(applyChanges(source, formatKoma(source).changes)).toBe(source)
      expect(await checkErrors(source)).toEqual([])
    },
  )

  it('CLI-020: warnings go to stderr with their page; --from names the importer', async () => {
    const { err } = await importFile('beamer-en.tex', read('beamer-en.tex'))
    expect(err).toContain(
      'beamer-en.tex: page 3: warning: linked-image: The picture figures/quadrat.png is linked, not carried; keep it beside the document\n',
    )
    const named = await importFile(
      'deck.html',
      '<section><h2>Kelp</h2></section>',
      '--from',
      'reveal',
    )
    expect(named.result).toEqual({ file: 'deck.html', from: 'reveal', source: '[title: Kelp]\n' })
    expect((await importFile('deck.tex', '\\documentclass{beamer}', '--from', 'reveal')).code).toBe(
      2,
    )
  })

  it('CLI-020: a .tex no importer detects and a page with no slides are refused', async () => {
    const article = await importFile('paper.tex', '\\documentclass{article}\n')
    expect(article.code).toBe(2)
    expect(article.err).toContain('paper.tex is not a file koma import reads as LaTeX Beamer')
    const page = await importFile('page.html', '<div class="reveal"></div>')
    expect(page.code).toBe(2)
    expect(page.err).toContain('has no Reveal.js sections')
  })

  it('CLI-020, IO-019: a PDF is written as a .komadoc carrying it, and refused without one', async () => {
    const pdf = new TextEncoder().encode(
      '%PDF-1.4\n2 0 obj\n<< /Type /Pages /Count 2 /MediaBox [0 0 960 540] >>\nendobj\n%%EOF\n',
    )
    const t = env({ 'talk.pdf': pdf.slice() })
    expect(await run(['import', 'talk.pdf', '-o', 'talk.komadoc', '--json'], t.e)).toBe(0)
    expect(JSON.parse(t.out())).toEqual({ file: 'talk.pdf', out: 'talk.komadoc' })
    expect(t.disk.get('talk.pdf')).toEqual(pdf)
    const opened = await readKomaDoc(t.disk.get('talk.komadoc') ?? new Uint8Array())
    expect(opened.assets.find((asset) => asset.path === 'assets/talk.pdf')?.bytes).toEqual(pdf)
    expect(opened.source).toContain('![](assets/talk.pdf#page=1)')
    expect(opened.source).toContain('![](assets/talk.pdf#page=2)')
    expect(await run(['check', 'talk.komadoc', '--json'], t.e)).toBe(0)
    // As for a presentation's pictures, .koma or no -o writes nothing (CLI-017).
    for (const args of [
      ['import', 'talk.pdf'],
      ['import', 'talk.pdf', '-o', 'talk.koma'],
    ]) {
      const again = env({ 'talk.pdf': pdf.slice() })
      expect(await run(args, again.e), args.join(' ')).toBe(2)
      expect(again.err()).toContain('name a new .komadoc with -o')
      expect(again.disk.has('talk.koma')).toBe(false)
      expect(again.out()).toBe('')
    }
  })
})
