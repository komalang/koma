import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { createThemeSnapshot } from '../io/public/theme-snapshot'
import { type Env, run } from './koma'
import { freezeTheme } from './theme-snapshot'

const mocked = vi.hoisted(() => ({ collect: vi.fn() }))
vi.mock('./browser', () => ({ exportInBrowser: mocked.collect }))
const roots: string[] = []
afterEach(async () => {
  mocked.collect.mockReset()
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})
const original =
  '﻿===\r\ntitle: Sample\r\ntheme: "./source/theme.koma" # retain comment\r\n===\r\n+++\r\n\r\n[title: Keep text]\r\n'
const theme =
  '===\ntitle: Example\n===\n+++\n---\nlayout: pair\n---\n[title x=5% y=5% w=90% h=10%: Example]\n'
async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'koma-freeze-'))
  roots.push(root)
  await mkdir(join(root, 'source'))
  const file = join(root, 'deck.koma')
  await writeFile(file, original)
  await writeFile(join(root, 'source/theme.koma'), theme)
  await writeFile(join(root, 'source/paper.svg'), '<svg/>')
  const closure = [
    { path: 'source/theme.koma', bytes: Buffer.from(theme) },
    { path: 'source/paper.svg', bytes: Buffer.from('<svg/>') },
  ]
  mocked.collect.mockResolvedValue({ themeFiles: closure })
  return { root, file, closure }
}

it('SLD-014: explicit freeze copies exact bytes and changes only the existing theme value', async () => {
  const { root, file, closure } = await fixture()
  const expected = createHash('sha256').update(original).digest('hex')
  const result = await freezeTheme(file, { dist: root }, expected)
  expect(await readFile(file, 'utf8')).toBe(
    original.replace('"./source/theme.koma"', result.reference),
  )
  expect(await readFile(join(root, 'source/theme.koma'), 'utf8')).toBe(theme)
  const snapshot = await createThemeSnapshot('./source/theme.koma', closure)
  for (const copy of snapshot.files)
    expect(await readFile(join(root, copy.path))).toEqual(Buffer.from(copy.bytes))
  expect(result.changed).toBe(true)
})

it('SLD-014: refuses a stale user revision before dependency collection or copy', async () => {
  const { root, file } = await fixture()
  await expect(freezeTheme(file, { dist: root }, 'stale')).rejects.toThrow('--if-digest')
  expect(mocked.collect).not.toHaveBeenCalled()
  expect(await readdir(root)).toEqual(['deck.koma', 'source'])
  expect(await readFile(file, 'utf8')).toBe(original)
})

it('SLD-014: document edits during preparation survive and prevent the theme switch', async () => {
  const { root, file, closure } = await fixture()
  mocked.collect.mockImplementation(async () => {
    await writeFile(file, `${original}// changed\r\n`)
    return { themeFiles: closure }
  })
  await expect(freezeTheme(file, { dist: root })).rejects.toThrow('Document changed')
  expect(await readFile(file, 'utf8')).toBe(`${original}// changed\r\n`)
})

it('SLD-014: changed or missing selected dependencies prevent source changes', async () => {
  const { root, file, closure } = await fixture()
  mocked.collect.mockImplementation(async () => {
    await writeFile(join(root, 'source/paper.svg'), 'changed')
    return { themeFiles: closure }
  })
  await expect(freezeTheme(file, { dist: root })).rejects.toThrow('Theme resource changed')
  expect(await readFile(file, 'utf8')).toBe(original)
  mocked.collect.mockImplementation(async () => {
    await rm(join(root, 'source/paper.svg'))
    return { themeFiles: closure }
  })
  await expect(freezeTheme(file, { dist: root })).rejects.toThrow()
  expect(await readFile(file, 'utf8')).toBe(original)
})

it('SLD-014: pre-existing mismatched or linked snapshot destinations are never overwritten', async () => {
  const { root, file, closure } = await fixture()
  const snapshot = await createThemeSnapshot('./source/theme.koma', closure)
  const target = snapshot.reference.slice(2).replace(/\/theme.koma$/, '')
  await mkdir(join(root, target), { recursive: true })
  await writeFile(join(root, target, 'theme.koma'), 'different')
  await expect(freezeTheme(file, { dist: root })).rejects.toThrow()
  expect(await readFile(join(root, target, 'theme.koma'), 'utf8')).toBe('different')
  expect(await readFile(file, 'utf8')).toBe(original)
  await rm(join(root, target), { recursive: true })
  await symlink(join(root, 'source'), join(root, target))
  await expect(freezeTheme(file, { dist: root })).rejects.toThrow()
  expect(await readFile(file, 'utf8')).toBe(original)
  expect(await readFile(join(root, 'source/theme.koma'), 'utf8')).toBe(theme)
})

it('CLI-013, SLD-014: theme freeze reports a stale user version as a condition and never collects bytes', async () => {
  const { root, file } = await fixture()
  let output = ''
  const env: Env = {
    read: () => {
      throw Error('Ordinary document read must not run')
    },
    exists: () => true,
    write: () => {
      throw Error('Ordinary write must not run')
    },
    makeFolder: () => {},
    stdout: (text) => {
      output += text
    },
    stderr: () => {},
    freezeTheme: (file, expected) => freezeTheme(file, { dist: root }, expected),
  }
  expect(await run(['theme', 'freeze', file, '--if-version', 'stale', '--json'], env)).toBe(1)
  expect(JSON.parse(output)).toMatchObject({
    reason: 'digest-mismatch',
    digest: createHash('sha256').update(original).digest('hex'),
  })
  expect(mocked.collect).not.toHaveBeenCalled()
  expect(await readFile(file, 'utf8')).toBe(original)
})
