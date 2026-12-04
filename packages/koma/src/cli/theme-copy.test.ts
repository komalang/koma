import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { editText } from '../core/lang/edit'
import { readKomaTheme } from '../core/lang/semantics/pages/koma-theme'
import { applyChange } from '../core/lang/text'
import { OFFICIAL_THEMES } from '../core/model/themes/official-themes'
import { SHIPPED_THEMES } from '../core/model/themes/theme'
import { run } from './koma'
import { copyTheme } from './theme-copy'

const roots: string[] = []
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'koma-theme-copy-'))
  roots.push(root)
  await mkdir(join(root, 'original'))
  return root
}
async function cli(source: string, out: string) {
  let output = ''
  const code = await run(['theme', 'copy', source, '-o', out, '--json'], {
    read: readFileSync,
    exists: existsSync,
    write: () => {
      throw Error('Original document writer must not run')
    },
    makeFolder: () => {
      throw Error('Ordinary output writer must not run')
    },
    stdout: (text) => {
      output += text
    },
    stderr: () => {},
    copyTheme,
  })
  return { code, result: JSON.parse(output) }
}
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

it.each(SHIPPED_THEMES)(
  'THM-002 CLI-013: CLI duplicates %s into an editable ordinary theme document',
  async (name) => {
    const root = await fixture()
    const output = join(root, 'copy')
    const result = await cli(name, output)
    expect(result.code).toBe(0)
    const bytes = await readFile(join(output, 'theme.koma'))
    expect(bytes.toString()).toBe(OFFICIAL_THEMES[name])
    expect(readKomaTheme(bytes.toString())).toEqual(readKomaTheme(OFFICIAL_THEMES[name]))
    expect(result.result.files).toEqual([{ path: 'theme.koma', hash: hash(bytes) }])
    // This is a regular source, not an immutable snapshot or a changed deck reference.
    await writeFile(join(output, 'theme.koma'), `${bytes.toString()}\n`)
    expect(await readFile(join(output, 'theme.koma'), 'utf8')).toBe(`${bytes.toString()}\n`)
  },
)

it('THM-002 THM-005: CLI preserves custom layout, CSS, source bytes and relative image identity', async () => {
  const root = await fixture()
  await mkdir(join(root, 'original/a'))
  await mkdir(join(root, 'original/b'))
  const source =
    '﻿===\r\ntitle: Fictional\r\ncss: |\r\n  title { color: #123456; }\r\n===\r\n+++\r\n---\r\nlayout: content\r\n---\r\n[title x=5% y=5% w=90% h=10%: Sample]\r\n[figure:\r\n  [image src="a/mark.svg" alt=One:]\r\n  One\r\n]\r\n[figure:\r\n  [image src="b/mark.svg" alt=Two:]\r\n  Two\r\n]\r\n'
  expect(readKomaTheme(source.replace(/^\uFEFF/, '').replaceAll('\r\n', '\n')).problems).toEqual([])
  const original = join(root, 'original/theme.koma')
  await writeFile(original, source)
  await writeFile(join(root, 'original/a/mark.svg'), '<svg>one</svg>')
  await writeFile(join(root, 'original/b/mark.svg'), '<svg>two</svg>')
  const result = await cli(original, join(root, 'copy'))
  expect(result.code, JSON.stringify(result.result)).toBe(0)
  for (const path of ['theme.koma', 'a/mark.svg', 'b/mark.svg'])
    expect(await readFile(join(root, 'copy', path))).toEqual(
      await readFile(join(root, 'original', path)),
    )
  expect(await readFile(original, 'utf8')).toBe(source)
  expect((await cli(original, join(root, 'copy'))).code).not.toBe(0)
  expect(await readFile(join(root, 'copy/a/mark.svg'), 'utf8')).toBe('<svg>one</svg>')
})

it.each([
  '[figure src="missing.svg" alt=Missing: Missing]',
  '[figure src="../outside.svg" alt=Outside: Outside]',
  '[figure src=https://example.invalid/mark.svg alt=Remote: Remote]',
  'css: |\n  @font-face {font-family: sample; src: url(data:font/woff2;base64,AA==);}',
  'css: |\n  @font-face {font-family: sample; src: url(font.woff2);}',
])(
  'THM-002 THM-005: incomplete or unverified copies refuse before creating the destination (%s)',
  async (body) => {
    const root = await fixture()
    const original = join(root, 'original/theme.koma')
    const source = body.startsWith('css:')
      ? `===\ntitle: Fictional\n${body}\n===\n`
      : `===\ntitle: Fictional\n===\n---\n${body}\n`
    await writeFile(original, source)
    await writeFile(join(root, 'original/font.woff2'), 'fictional')
    const before = await readFile(original)
    const refused = await cli(original, join(root, 'copy'))
    expect(refused.code).toBe(1)
    expect(refused.result.reason).toBe('incomplete')
    if (body.includes('@font-face')) expect(refused.result.message).toContain('Font redistribution')
    expect(await readdir(root)).toEqual(['original'])
    expect(await readFile(original)).toEqual(before)
  },
)

it('THM-002: existing destination and linked source cannot be overwritten', async () => {
  const root = await fixture()
  const original = join(root, 'original/theme.koma')
  await writeFile(original, OFFICIAL_THEMES.default)
  await mkdir(join(root, 'copy'))
  await writeFile(join(root, 'copy/theme.koma'), 'keep')
  expect((await cli(original, join(root, 'copy'))).code).not.toBe(0)
  expect(await readFile(join(root, 'copy/theme.koma'), 'utf8')).toBe('keep')
  await symlink(original, join(root, 'theme.koma'))
  expect((await cli(join(root, 'theme.koma'), join(root, 'other'))).code).not.toBe(0)
  expect(await readFile(original, 'utf8')).toBe(OFFICIAL_THEMES.default)
})

it('THM-002 LANG-014: copied built-in samples accept normal versioned attribute edits and reset', async () => {
  const root = await fixture()
  const copied = await cli('default', join(root, 'copy'))
  expect(copied.code).toBe(0)
  const file = copied.result.theme
  const original = (await readFile(file)).toString()
  const edit = (text: string, value: string | null) => {
    const version = hash(Buffer.from(text))
    const done = editText(
      { text, version },
      version,
      { page: 1, name: 'title' },
      {
        attrs: { 'data-custom': value === null ? null : { type: 'string', value } },
      },
    )
    if (!done.ok) throw new Error(done.reason)
    return applyChange(text, done.change)
  }
  const edited = edit(original, '#123456')
  expect(edited).not.toEqual(original)
  expect(readKomaTheme(edited).problems).toEqual([])
  expect(edit(edited, null)).toEqual(original)
  expect(OFFICIAL_THEMES.default).toBe(original)
})

it('THM-002 THM-005: ordinary embedded images stay intact', async () => {
  const root = await fixture()
  const file = join(root, 'original/theme.koma')
  const imageCss = 'css: |\n  page { background-image: url(data:image/png;base64,AA==); }\n'
  await writeFile(file, `===\ntitle: Fictional\n${imageCss}===\n`)
  expect((await cli(file, join(root, 'copy'))).code).toBe(0)
  expect(await readFile(join(root, 'copy/theme.koma'))).toEqual(await readFile(file))
})

it('CLI-013: koma copies only the themes it carries; KomaDocs-only themes are not offered', async () => {
  const notCarried = Object.keys(OFFICIAL_THEMES).filter(
    (name) => !(SHIPPED_THEMES as readonly string[]).includes(name),
  )
  for (const name of notCarried) {
    const root = await fixture()
    let output = ''
    let errors = ''
    const code = await run(['theme', 'copy', name, '-o', join(root, 'copy'), '--json'], {
      read: readFileSync,
      exists: existsSync,
      write: () => {
        throw Error('Original document writer must not run')
      },
      makeFolder: () => {},
      stdout: (text) => {
        output += text
      },
      stderr: (text) => {
        errors += text
      },
      copyTheme,
    })
    // A name koma does not carry is a usage error (CLI-001), answered with the names it does carry.
    expect(code, name).toBe(2)
    expect(JSON.parse(output).reason).toBe('usage')
    for (const shipped of SHIPPED_THEMES) expect(errors, name).toContain(shipped)
    expect(existsSync(join(root, 'copy'))).toBe(false)
  }
})
