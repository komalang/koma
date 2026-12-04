// koma import reads Marp, Slidev and Quarto slides as well as plain Markdown (CLI-019, IO-016).
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../core/lang/format'
import { importMarkdownMarks } from '../core/notes/external-markdown-marks'
import { detectMarkdownDialect } from './commands/import-document'
import { run } from './koma'
import { env } from './koma.test-util'

const CORPUS = fileURLToPath(
  new URL('../../../../tests/fixtures/import-dialects/', import.meta.url),
)
const FIXTURES = readdirSync(CORPUS).sort()
const read = (name: string) => readFileSync(`${CORPUS}${name}`, 'utf8')

/** What each fictional fixture is read as when `--from` is left out. */
const EXPECTED: Record<string, string> = {
  'marp-en.md': 'marp',
  'marp-ja.md': 'marp',
  'slidev-en.md': 'slidev',
  'slidev-ja.md': 'slidev',
  'quarto-en.qmd': 'quarto',
  'quarto-ja.qmd': 'quarto',
  'plain-en.md': 'gfm',
  'plain-ja.md': 'commonmark',
}

async function importFile(name: string, text: string, ...args: string[]) {
  const files = env({ [name]: text })
  const code = await run(['import', name, '--json', ...args], files.e)
  const result =
    code === 0 ? (JSON.parse(files.out()) as { from: string; source: string }) : undefined
  return { code, result, err: files.err(), input: files.text(name) }
}

/** `koma check` run in process on the imported source: its error findings. */
async function checkErrors(source: string) {
  const files = env({ 'deck.koma': source })
  await run(['check', 'deck.koma', '--json'], files.e)
  const { findings } = JSON.parse(files.out()) as { findings: { level: string; code: string }[] }
  return findings.filter((finding) => finding.level === 'error')
}

describe('CLI-019, IO-016: the fictional corpus imports and passes koma check', () => {
  it('IO-016: the corpus has Marp, Slidev, Quarto and plain Markdown in English and Japanese', () => {
    expect(FIXTURES).toEqual(Object.keys(EXPECTED).sort())
  })

  it.each(FIXTURES.map((name) => [name]))(
    'CLI-019, IO-016: %s is read as its own format, formatted, and has no error in koma check',
    async (name) => {
      const text = read(name)
      const { code, result, input } = await importFile(name, text)
      expect(code).toBe(0)
      expect(result?.from).toBe(EXPECTED[name])
      expect(input).toBe(text)
      const source = result?.source ?? ''
      expect(applyChanges(source, formatKoma(source).changes)).toBe(source)
      expect(await checkErrors(source)).toEqual([])
    },
  )

  it.each(FIXTURES.filter((name) => name.startsWith('plain-')).map((name) => [name]))(
    'CLI-004, IO-010: plain Markdown %s stays byte for byte the translation alone',
    async (name) => {
      const text = read(name)
      const { result } = await importFile(name, text)
      expect(result?.source).toBe(importMarkdownMarks(text, detectMarkdownDialect(text)))
    },
  )

  it('IO-012, IO-016: what is not carried is said on stderr with its page', async () => {
    const { err } = await importFile('slidev-en.md', read('slidev-en.md'))
    expect(err).toContain(
      'slidev-en.md: page 4: warning: unsupported: The Vue component <Counter> is left out; its text is kept\n',
    )
    expect(err).toContain(
      'slidev-en.md: warning: metadata: The Slidev theme, transition are not carried',
    )
  })
})

describe('CLI-019: --from names the importer or the Markdown flavour', () => {
  const marp = '# Tide\n\n<!-- _class: lead -->\n\n_quiet_ pools\n'

  it('CLI-019: a slide tool by name reads the file as its slides; markdown reads it as plain Markdown', async () => {
    const plain = '# Tide\n\nText\n'
    const named = await importFile('talk.md', plain, '--from', 'slidev')
    expect(named.result).toEqual({
      file: 'talk.md',
      from: 'slidev',
      source: '---\nlayout: cover\n---\n\n[title: Tide]\n\n[subtitle: Text]\n',
    })
    const asMarkdown = await importFile('talk.md', marp, '--from', 'markdown')
    expect(asMarkdown.result?.from).toBe('commonmark')
    expect(asMarkdown.result?.source).toBe(importMarkdownMarks(marp, 'commonmark'))
    const flavour = await importFile('talk.md', marp, '--from', 'gfm')
    expect(flavour.result?.from).toBe('gfm')
    expect((await importFile('talk.md', marp)).result?.from).toBe('marp')
    expect((await importFile('kelp.md', '## Kelp\n', '--from', 'quarto')).result?.from).toBe(
      'quarto',
    )
  })

  it('CLI-019: .qmd is taken, and an importer that does not read the extension or an unknown name exits 2', async () => {
    expect((await importFile('kelp.qmd', '## 藻場\n\n本文\n')).result?.source).toBe(
      '[title: 藻場]\n\n[main: 本文]\n',
    )
    expect((await importFile('kelp.qmd', '## Kelp\n', '--from', 'marp')).code).toBe(2)
    expect((await importFile('kelp.qmd', '## Kelp\n', '--from', 'gfm')).code).toBe(2)
    expect((await importFile('talk.md', marp, '--from', 'textile')).code).toBe(2)
    expect((await importFile('talk.txt', marp)).code).toBe(2)
    expect((await importFile('talk.md', '�', '--from', 'marp')).code).toBe(0)
  })
})
