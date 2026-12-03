import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { readText as readKoma } from '../core/lang/text'
import { readDeckCssFiles } from '../io/public/deck-css-files'
import { readKomaDoc } from '../io/public/komadoc'
import { readText } from '../io/public/text-format'
import { verifyThemeSnapshot } from '../io/public/theme-snapshot'
import { type Env, run } from './koma'
import { localFiles } from './local-files'
import { packageLocalDocument } from './package'

const roots: string[] = []
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
})
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const themeKoma = (css: string) =>
  `===\ntitle: Local\ncss: |\n  ${css.replaceAll('\n', '\n  ')}\n===\n`
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'koma-package-cli-'))
  roots.push(root)
  await mkdir(join(root, 'themes/local'), { recursive: true })
  const source =
    '\ufeff===\r\ntheme: ./themes/local/theme.koma\r\n===\r\n[title: Fictional]\r\n[table src="data.csv": Values]\r\n'
  const content = new Map([
    ['deck.koma', source],
    ['themes/local/theme.koma', themeKoma('page { background-image: url(plot.svg); }')],
    ['themes/local/plot.svg', '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0L1 1"/></svg>'],
    ['data.csv', 'name,value\r\nA,1\r\n'],
  ])
  for (const [path, text] of content) await writeFile(join(root, path), text)
  const file = join(root, 'deck.koma'),
    out = join(root, 'copy.komadoc')
  const env: Env = {
    read: readFileSync,
    exists: existsSync,
    write: writeFileSync,
    stdout: () => {},
    stderr: () => {},
    makeFolder: () => {},
    packageDeck: (path, text, version) => packageLocalDocument(path, text, version, ''),
  }
  return { root, file, out, env, source, content }
}
it('THM-002 THM-005 SLD-014: CLI exports a local theme.koma and exact assets without a browser', async () => {
  const f = await fixture()
  expect(await run(['pack', f.file, '-o', f.out], f.env)).toBe(0)
  const opened = await readKomaDoc(new Uint8Array(await readFile(f.out)))
  const source = readText(opened.source)
  expect(source.format).toEqual({ bom: true, ending: '\r\n' })
  const reference = readKoma(source.text).settings.theme
  expect(reference).toMatch(/^assets\/themes\/koma-snapshot-[a-f0-9]{64}\/theme\.koma$/)
  const theme = opened.assets.filter((a) => a.path.startsWith('assets/themes/'))
  await verifyThemeSnapshot(`./${reference}`, theme)
  for (const name of ['theme.koma', 'plot.svg']) {
    const bytes = theme.find((a) => a.path.endsWith(`/${name}`))?.bytes
    expect(bytes).toBeDefined()
    expect(hash(bytes as Uint8Array)).toBe(
      hash(Buffer.from(f.content.get(`themes/local/${name}`) ?? '')),
    )
  }
  expect(opened.assets.some((a) => a.path.endsWith('/data.csv'))).toBe(true)
  for (const [path, text] of f.content)
    expect(await readFile(join(f.root, path), 'utf8')).toBe(text)
})
it.each(['missing', 'outside', 'remote', 'font', 'collision', 'symlink'] as const)(
  'THM-005 SLD-014: CLI refuses %s dependencies before replacing an existing output',
  async (kind) => {
    const f = await fixture()
    if (kind === 'missing') await rm(join(f.root, 'themes/local/plot.svg'))
    if (kind === 'outside')
      await writeFile(
        join(f.root, 'themes/local/theme.koma'),
        themeKoma('page { background:url(../outside.svg) }'),
      )
    if (kind === 'remote')
      await writeFile(
        join(f.root, 'themes/local/theme.koma'),
        themeKoma('page { background:url(https://example.invalid/a.svg) }'),
      )
    if (kind === 'font') {
      await writeFile(join(f.root, 'themes/local/font.woff2'), new Uint8Array([1]))
      await writeFile(
        join(f.root, 'themes/local/theme.koma'),
        themeKoma('@font-face {font-family: custom; src:url(font.woff2)}'),
      )
    }
    if (kind === 'collision') {
      await writeFile(join(f.root, 'themes/local/Plot.svg'), '<svg/>')
      await writeFile(
        join(f.root, 'themes/local/theme.koma'),
        themeKoma('page {background:url(plot.svg); mask:url(Plot.svg)}'),
      )
    }
    if (kind === 'symlink') {
      await rm(join(f.root, 'themes/local/plot.svg'))
      await symlink(join(f.root, 'data.csv'), join(f.root, 'themes/local/plot.svg'))
    }
    await writeFile(f.out, 'existing output')
    expect(await run(['pack', f.file, '-o', f.out, '--force'], f.env)).not.toBe(0)
    expect(await readFile(f.out, 'utf8')).toBe('existing output')
    expect(await readFile(f.file, 'utf8')).toBe(f.source)
  },
)

it('THM-005 SLD-014: embedded font data URLs are refused in CLI pack --force', async () => {
  const f = await fixture()
  expect(await run(['pack', f.file, '-o', f.out], f.env)).toBe(0)
  const output = hash(await readFile(f.out))
  await writeFile(
    join(f.root, 'themes/local/theme.koma'),
    themeKoma(
      '@font-face{font-family:Fictional;src:url(data:application/font-woff;base64,AAECAw==)}',
    ),
  )
  const paths = [...f.content.keys()]
  const originals = await Promise.all(
    paths.map(async (path) => hash(await readFile(join(f.root, path)))),
  )
  let diagnostic = ''
  f.env.stdout = (text) => {
    diagnostic += text
  }
  expect(await run(['pack', f.file, '-o', f.out, '--force', '--json'], f.env)).toBe(1)
  expect(JSON.parse(diagnostic)).toMatchObject({ reason: 'incomplete' })
  expect(JSON.parse(diagnostic).message).toContain('Font redistribution')
  expect(hash(await readFile(f.out))).toBe(output)
  expect(
    await Promise.all(paths.map(async (path) => hash(await readFile(join(f.root, path))))),
  ).toEqual(originals)
})

it('AST-003 SLD-014: CLI carries document and page-class backgrounds with escaped paths and same-name different bytes', async () => {
  const f = await fixture()
  await mkdir(join(f.root, 'figs'), { recursive: true })
  await mkdir(join(f.root, 'other'), { recursive: true })
  const first = '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="3"/>'
  const second = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jAo0AAAAASUVORK5CYII=',
    'base64',
  )
  await writeFile(join(f.root, 'figs/a b.svg'), first)
  await writeFile(join(f.root, 'other/a b.svg'), first.replace('width="2"', 'width="4"'))
  await writeFile(join(f.root, 'figs/bg.png'), second)
  const source =
    '﻿===\r\ncss: |\r\n  /* 日本語 😀 */\r\n  page{background:url("./figs/a\\20 b.svg") center/cover}\r\n   page.page{background-image:url(other/a\\ b.svg),url(figs/bg.png)}\r\n===\r\n[title: Fictional]\r\n+++\r\n---\r\nclass: page\r\n---\r\n[box: Page]\r\n'
  await writeFile(f.file, source)
  const paths = ['deck.koma', 'figs/a b.svg', 'other/a b.svg', 'figs/bg.png']
  const before = await Promise.all(
    paths.map(async (path) => hash(await readFile(join(f.root, path)))),
  )
  expect(await run(['pack', f.file, '-o', f.out], f.env)).toBe(0)
  const opened = await readKomaDoc(new Uint8Array(await readFile(f.out)))
  expect(opened.source).toContain('/* 日本語 😀 */\r\n')
  expect(opened.source).toContain('assets/imported/figs/a\\ b.svg')
  expect(opened.source).toContain('assets/imported/other/a\\ b.svg')
  for (const path of paths.slice(1)) {
    const asset = opened.assets.find((asset) => asset.path === `assets/imported/${path}`)
    expect(hash(asset?.bytes as Uint8Array)).toBe(hash(await readFile(join(f.root, path))))
  }
  expect(
    await Promise.all(paths.map(async (path) => hash(await readFile(join(f.root, path))))),
  ).toEqual(before)
})
it.each([
  'missing.svg',
  '../a.svg',
  'https://example.invalid/a.svg',
  'data:image/svg+xml,abc',
  'a.svg#fragment',
])('AST-003 SLD-014: CSS dependency %s fails before CLI --force replaces output', async (url) => {
  const f = await fixture()
  const source = `===\ncss: |\n  page{background-image:url("${url}")}\n===\n[title: Fictional]\n`
  await writeFile(f.file, source)
  await writeFile(f.out, 'previous package')
  const before = await Promise.all(
    [...f.content.keys()].map(async (path) => hash(await readFile(join(f.root, path)))),
  )
  expect(await run(['pack', f.file, '-o', f.out, '--force'], f.env)).not.toBe(0)
  expect(await readFile(f.out, 'utf8')).toBe('previous package')
  expect(
    await Promise.all(
      [...f.content.keys()].map(async (path) => hash(await readFile(join(f.root, path)))),
    ),
  ).toEqual(before)
})

it('LANG-002 KDOC-002: a style sheet named in `css:` is packed with the pictures it uses, both moved', async () => {
  const f = await fixture()
  await mkdir(join(f.root, 'styles'))
  await mkdir(join(f.root, 'figs'))
  const sheet = '/* 日本語 */\npage.dark { background: url(figs/bg.svg) }\n'
  await writeFile(join(f.root, 'styles/deck.css'), sheet)
  await writeFile(join(f.root, 'figs/bg.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>')
  const source =
    '===\ncss:\n  - |\n    title { color: red }\n  - ./styles/deck.css\n===\n[title: Fictional]\n'
  await writeFile(f.file, source)
  const said: string[] = []
  expect(
    await run(['pack', f.file, '-o', f.out], { ...f.env, stderr: (text) => said.push(text) }),
    said.join(''),
  ).toBe(0)
  const opened = await readKomaDoc(new Uint8Array(await readFile(f.out)))
  expect(opened.source).toContain('  - assets/imported/styles/deck.css\n')
  expect(opened.source).toContain('title { color: red }')
  const packed = opened.assets.find((asset) => asset.path === 'assets/imported/styles/deck.css')
  expect(packed).toBeDefined()
  expect(new TextDecoder().decode(packed?.bytes)).toBe(
    sheet.replace('url(figs/bg.svg)', 'url(assets/imported/figs/bg.svg)'),
  )
  expect(opened.assets.some((asset) => asset.path === 'assets/imported/figs/bg.svg')).toBe(true)
  // The original folder is never changed.
  expect(await readFile(join(f.root, 'styles/deck.css'), 'utf8')).toBe(sheet)
})

it('LANG-002: a missing, linked or oversized style sheet refuses the package', async () => {
  for (const kind of ['missing', 'linked', 'oversized']) {
    const f = await fixture()
    const outside = `${f.root}-outside.css`
    if (kind === 'linked') {
      await writeFile(outside, 'title {}')
      await symlink(outside, join(f.root, 'deck.css'))
    }
    if (kind === 'oversized')
      await writeFile(join(f.root, 'deck.css'), `/*${'x'.repeat(300 * 1024)}*/`)
    await writeFile(f.file, '===\ncss: deck.css\n===\n[title: Fictional]\n')
    await writeFile(f.out, 'previous package')
    expect(await run(['pack', f.file, '-o', f.out, '--force'], f.env), kind).not.toBe(0)
    expect(await readFile(f.out, 'utf8')).toBe('previous package')
    await rm(outside, { force: true })
  }
})

it('LANG-002 CLI-010: koma check reads the style sheets `css:` names, inside the folder only', async () => {
  const f = await fixture()
  const out: string[] = []
  const env: Env = {
    ...f.env,
    stdout: (text) => out.push(text),
    readStyles: async (file, text) => {
      const files = await localFiles(file)
      return readDeckCssFiles(
        text,
        async (path) => new Uint8Array((await files.readStyle(path)).bytes),
      )
    },
  }
  await writeFile(join(f.root, 'deck.css'), 'title { color: red }\n')
  await writeFile(`${f.root}-outside.css`, 'title {}')
  await symlink(`${f.root}-outside.css`, join(f.root, 'linked.css'))
  await writeFile(
    f.file,
    '===\ncss:\n  - deck.css\n  - linked.css\n  - missing.css\n===\n[title: A]\n',
  )
  try {
    expect(await run(['check', f.file, '--json'], env)).toBe(1)
    const findings = JSON.parse(out.join('')).findings as { code: string; detail?: string }[]
    expect(findings.filter((f) => f.code === 'css-file-unavailable').map((f) => f.detail)).toEqual([
      'linked.css',
      'missing.css',
    ])
  } finally {
    await rm(`${f.root}-outside.css`, { force: true })
  }
})

it('CLI-014 TBL-007: CLI packs wrapped Markdown tables (with caption and notes) beside a CSV table', async () => {
  const f = await fixture()
  const source =
    '[title: Fictional]\n\n+++\n\n[table:\n| a | b |\n| --- | --- |\n| 1 | 2 |\n]\n\n+++\n\n[table widths=(1, 2):\nCaption\n\n| a | b |\n| --- | --- |\n| 1 | 2 |\n\nValues are fictional.\n]\n\n+++\n\n[table src="data.csv": Values\n\nA note.]\n'
  await writeFile(f.file, source)
  let out = ''
  f.env.stdout = (text) => {
    out += text
  }
  f.env.stderr = f.env.stdout
  expect(await run(['pack', f.file, '-o', f.out], f.env), out).toBe(0)
  const opened = await readKomaDoc(new Uint8Array(await readFile(f.out)))
  const text = readText(opened.source).text
  expect(text).toContain('[table:\n| a | b |')
  expect(text).toContain('Values are fictional.')
  expect(text).toContain('src="assets/imported/data.csv"')
  expect(opened.assets.some((a) => a.path === 'assets/imported/data.csv')).toBe(true)
})

it('CLI-014: CLI names a genuinely missing table source in its refusal', async () => {
  const f = await fixture()
  await writeFile(f.file, '[title: Fictional]\n\n+++\n\n[table src="data/missing.csv": Values]\n')
  let out = ''
  f.env.stdout = (text) => {
    out += text
  }
  f.env.stderr = f.env.stdout
  expect(await run(['pack', f.file, '-o', f.out, '--json'], f.env)).not.toBe(0)
  expect(out, out).toContain('data/missing.csv')
  expect(out).not.toMatch(/resource: ?["\n]/)
  expect(existsSync(f.out)).toBe(false)
})

it('CLI-014: CLI names the [table] whose source cannot be a CSV dependency', async () => {
  const f = await fixture()
  await writeFile(f.file, '[title: Fictional]\n\n+++\n\n[table src="notes.txt": Values]\n')
  let out = ''
  f.env.stdout = (text) => {
    out += text
  }
  f.env.stderr = f.env.stdout
  expect(await run(['pack', f.file, '-o', f.out, '--json'], f.env)).not.toBe(0)
  expect(out, out).toMatch(/the \[table\] on line 5/)
})
