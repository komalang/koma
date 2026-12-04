import { expect, it } from 'vitest'
import { readWritten, resolve } from '../../text'
import { pages, textOf } from '../../tree'
import { readKomaTheme } from './koma-theme'

it('THM-011: tags come from YAML and frames from positioned samples, not from sample text', () => {
  const source =
    '===\ntitle: Demo\ntags:\n  lab-theorem: {extends: box}\n===\n+++\n---\nlayout: pair\n---\n[lab-theorem slot=left x=10% y=20% w=40% h=60%: Sample]\n'
  const theme = readKomaTheme(source)
  expect(theme.problems).toEqual([])
  expect(theme.komaTags).toEqual({ 'lab-theorem': { extends: 'box' } })
  expect(theme.komaLayouts).toEqual({ pair: { left: [10, 20, 40, 60] } })
  const changed = readKomaTheme(source.replace(': Sample]', ': Any words]'))
  expect(changed.komaTags).toEqual(theme.komaTags)
  expect(changed.komaLayouts).toEqual(theme.komaLayouts)
})

it('uses the selected theme context without requiring a kind declaration', () => {
  const source =
    '===\ntitle: Editable theme\ntags: {lab-theorem: {extends: box}}\n===\n+++\n---\nlayout: example\n---\n[lab-theorem x=5% y=5% w=90% h=40%: Visible example]\n'
  const theme = readKomaTheme(source)
  expect(theme.problems).toEqual([])
  expect(theme.name).toBe('Editable theme')
  expect(theme.komaTags).toEqual({ 'lab-theorem': { extends: 'box' } })
  expect(pages(readWritten(source).tree).map(textOf)).toContain('Visible example')
  expect(source).not.toContain('kind:')
})

it('diagnoses selecting an ordinary page as a theme without inventing its slots', () => {
  const source =
    '+++\n---\nlayout: content\n---\n[title: Regular slide]\n[box x=5% y=5% w=50% h=50%: Kept]\n'
  const theme = readKomaTheme(source)
  expect(theme.komaLayouts).toEqual({})
  expect(theme.problems.join(' ')).toContain('needs a sample element with a position and size')
  expect(pages(readWritten(source).tree).map(textOf)).toContain('Regular slideKept')
})

it('admits an appearance-only theme without a kind marker or example page', () => {
  const theme = readKomaTheme('===\ncss: |\n  page { color: #123456 }\n===\n')
  expect(theme.komaLayouts).toEqual({})
  expect(theme.komaTags).toEqual({})
  expect(theme.problems).toEqual([])
  expect(theme.css).toContain('color: #123456')
})

it('LANG-011: a theme has no text styles; the old declarations are reported, not applied', () => {
  const source =
    '===\ntitle: Lab\ntextStyles:\n  warning: Warning\ncss: |\n  @text-style warning { color: red }\n===\n'
  const theme = readKomaTheme(source)
  expect('textStyles' in theme).toBe(false)
  expect(theme.problems.join(' ')).toContain('unknown-setting')
})

it('LANG-011: <u> and <span> in text are read as the characters written', () => {
  const source =
    '[main: <u>under</u> <span class="warning">**Important**</span> <span style="color:red">x</span>]\n'
  const read = readWritten(source)
  resolve(read)
  const tree = JSON.stringify(read.tree)
  for (const tag of ['<u>', '</u>', '<span class=\\"warning\\">', '<span style=\\"color:red\\">'])
    expect(tree).toContain(tag)
  for (const head of ['underline', 'text-style', 'character-style'])
    expect(tree).not.toContain(`"${head}"`)
})
