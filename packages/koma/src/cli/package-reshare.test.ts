import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import JSZip from 'jszip'
import { afterEach, expect, it, vi } from 'vitest'
import { meaning } from '../core/lang/semantics/meaning'
import { readKomaDoc } from '../io/public/komadoc'
import { newKomaDocInfo } from '../io/public/komadoc-info'
import { shareKomaDoc } from '../io/public/komadoc-share'
import { readText } from '../io/public/text-format'
import { writeCliFile } from './disk-write'
import { type Env, run } from './koma'

const encode = (text: string) => new TextEncoder().encode(text)
const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const roots: string[] = []
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true })
})
async function fixture(kind: 'plain' | 'koma' = 'plain') {
  const root = await mkdtemp(join(tmpdir(), 'koma-reshare-'))
  roots.push(root)
  const input = join(root, 'original.komadoc'),
    output = join(root, 'shared.komadoc')
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"/>'
  const resources = [
    { path: 'assets/plot.svg', bytes: encode(svg) },
    {
      path: 'assets/bg.png',
      bytes: new Uint8Array(
        Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jAo0AAAAASUVORK5CYII=',
          'base64',
        ),
      ),
    },
    { path: 'assets/results.csv', bytes: encode('name,value\r\n"日本語\nA",1\r\n') },
    { path: 'assets/results.tsv', bytes: encode('name\tvalue\nB\t2\n') },
  ]
  const theme = kind === 'plain' ? '' : '===\ntheme: ./themes/local/theme.koma\n===\n'
  if (kind === 'koma')
    resources.push(
      {
        path: 'themes/local/theme.koma',
        bytes: encode('===\ntitle: Fictional\ncss: |\n  page{background:url(paper.svg)}\n===\n'),
      },
      { path: 'themes/local/paper.svg', bytes: encode(svg) },
    )
  const text =
    theme +
    '===\ncss: |\n  /* keep 😀 */\n  page{background:url("./assets/bg.png")}\n   page.tail{background-image:url(assets/plot.svg)}\n===\n[title: 日本語]\n[figure src=assets/plot.svg: Caption]\n[table src=assets/results.csv: CSV]\n+++\n---\nclass: tail\n---\n[box: Text]\n[table src=assets/results.tsv: TSV]\n'
  const shared = await shareKomaDoc(
    { text, syntax: 'koma', format: { bom: true, ending: '\r\n' } },
    resources,
  )
  const zip = await JSZip.loadAsync(shared)
  zip.file('Content.textbundle/assets/unused.svg', '<svg id="unused"/>')
  zip.file(
    'Content.textbundle/info.json',
    JSON.stringify({
      ...newKomaDocInfo(),
      sourceURL: 'file:///fictional/original.koma',
      'org.example.editor': { privateNote: 'fictional' },
    }),
  )
  const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'STORE' })
  await writeFile(input, bytes)
  const packageDeck = vi.fn(async () => {
    throw Error('Never consult neighboring files for owned packages')
  })
  const read = vi.fn((path: string) => readFileSync(path))
  let json = ''
  const env: Env = {
    read,
    sameFile: (a, b) => {
      if (!existsSync(b)) return false
      const left = statSync(a),
        right = statSync(b)
      return left.dev === right.dev && left.ino === right.ino
    },
    exists: existsSync,
    write: writeCliFile,
    stdout: (text) => {
      json = text
    },
    stderr: () => {},
    makeFolder: () => {},
    packageDeck,
  }
  return { root, input, output, bytes, env, packageDeck, read, json: () => JSON.parse(json) }
}
it.each(['plain', 'koma'] as const)(
  'SLD-014 CLI-007: reshares owned %s packages through the CLI without metadata or unused materials',
  async (kind) => {
    const f = await fixture(kind)
    const original = await readKomaDoc(f.bytes)
    expect(await run(['pack', f.input, '-o', f.output, '--json'], f.env)).toBe(0)
    const result = await readKomaDoc(new Uint8Array(await readFile(f.output)))
    expect(result.source).toBe(original.source)
    expect(meaning(readText(result.source).text)).toBe(meaning(readText(original.source).text))
    expect(readText(result.source).format).toEqual({ bom: true, ending: '\r\n' })
    expect(result.info).toEqual(newKomaDocInfo())
    const expected = original.assets.filter((asset) => asset.path !== 'assets/unused.svg')
    expect(result.assets.map((a) => [a.path, hash(a.bytes)]).sort()).toEqual(
      expected.map((a) => [a.path, hash(a.bytes)]).sort(),
    )
    expect(hash(await readFile(f.input))).toBe(hash(f.bytes))
    expect(f.packageDeck).not.toHaveBeenCalled()
    expect(f.read.mock.calls.every(([path]) => path === f.input)).toBe(true)
    expect(f.json().digest).toBe(hash(f.bytes))
  },
)

it.each([
  'missing',
  'outside',
  'remote',
  'font',
  'corrupt',
  'traversal',
  'collision',
  'oversized',
  'mixed',
] as const)(
  'SLD-014 CLI-007: %s package input fails before --force can replace an existing output',
  async (kind) => {
    const f = await fixture()
    const zip = await JSZip.loadAsync(f.bytes)
    if (kind === 'missing' || kind === 'outside')
      zip.file(
        'Content.textbundle/text.koma',
        `[figure src=${kind === 'missing' ? 'assets/missing.svg' : '../plot.svg'}: ]`,
      )
    if (kind === 'remote')
      zip.file(
        'Content.textbundle/text.koma',
        '===\ncss: |\n  page{background:url(https://example.invalid/a.png)}\n===\n[title: Kept]',
      )
    if (kind === 'font')
      zip.file(
        'Content.textbundle/text.koma',
        '===\ncss: |\n  @font-face{font-family:Fictional;src:url(data:application/font-woff;base64,AAEC)}\n===\n[title: Kept]',
      )
    if (kind === 'traversal') zip.file('Content.textbundle/assets/../escaped.svg', '<svg/>')
    if (kind === 'collision') {
      zip.file('Content.textbundle/assets/A.svg', 'a')
      zip.file('Content.textbundle/assets/a.svg', 'b')
    }
    if (kind === 'mixed') zip.file('Content.textbundle/text.koma', '[title: Kept]\r\n[box: Body]\n')
    let bytes = await zip.generateAsync({ type: 'uint8array', compression: 'STORE' })
    if (kind === 'corrupt') bytes = bytes.slice(0, -1)
    if (kind === 'oversized') {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      for (let at = 0; at < bytes.length - 46; at++)
        if (view.getUint32(at, true) === 0x02014b50) {
          view.setUint32(at + 24, 17 * 1024 * 1024, true)
          break
        }
    }
    await writeFile(f.input, bytes)
    await writeFile(f.output, 'existing output')
    const names = (await readdir(f.root)).sort()
    expect(await run(['pack', f.input, '-o', f.output, '--force', '--json'], f.env)).not.toBe(0)
    expect(hash(await readFile(f.input))).toBe(hash(bytes))
    expect(await readFile(f.output, 'utf8')).toBe('existing output')
    expect((await readdir(f.root)).sort()).toEqual(names)
    expect(f.read.mock.calls.every(([path]) => path === f.input)).toBe(true)
    expect(f.packageDeck).not.toHaveBeenCalled()
  },
)
it('SLD-014: rejects archive changes and same-path outputs without touching foreign bytes', async () => {
  const f = await fixture()
  expect(await run(['pack', f.input, '-o', f.input, '--force'], f.env)).toBe(2)
  expect(hash(await readFile(f.input))).toBe(hash(f.bytes))
  await writeFile(f.output, 'existing output')
  const external = new Uint8Array([9, 8, 7])
  let reads = 0
  f.env.read = (path) => {
    if (++reads === 2) writeCliFile(f.input, external)
    return readFileSync(path)
  }
  expect(await run(['pack', f.input, '-o', f.output, '--force', '--json'], f.env)).toBe(1)
  expect(f.json().reason).toBe('digest-mismatch')
  expect(await readFile(f.input)).toEqual(Buffer.from(external))
  expect(await readFile(f.output, 'utf8')).toBe('existing output')
})
it('SLD-014 CLI-007: inherited no-clobber publication also protects package re-sharing', async () => {
  const f = await fixture()
  f.env.write = (path, bytes, options) => {
    writeCliFile(path, encode('foreign output'), { flag: 'wx' })
    writeCliFile(path, bytes, options)
  }
  expect(await run(['pack', f.input, '-o', f.output, '--json'], f.env)).toBe(2)
  expect(f.json().reason).toBe('exists')
  expect(await readFile(f.output, 'utf8')).toBe('foreign output')
  expect(hash(await readFile(f.input))).toBe(hash(f.bytes))
})

it('SLD-014 CLI-007: --force refuses an existing alias of the original archive', async () => {
  const f = await fixture()
  await symlink(f.input, f.output)
  expect(await run(['pack', f.input, '-o', f.output, '--force', '--json'], f.env)).toBe(2)
  expect(f.json().reason).toBe('usage')
  expect(hash(await readFile(f.input))).toBe(hash(f.bytes))
})
