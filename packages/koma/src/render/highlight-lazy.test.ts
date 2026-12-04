import { expect, it } from 'vitest'
import { highlight, highlightVersion, loadLanguages } from './code/highlight'

it('RND-005: a deck with no code Shiki knows does not start Shiki; the first such code does', async () => {
  const before = highlightVersion()
  await loadLanguages([])
  await loadLanguages(['koma'])
  await loadLanguages(['not-a-language'])
  // Nothing to colour, nothing loaded: the pages drawn so far stay as they are.
  expect(highlightVersion()).toBe(before)
  expect(highlight('x = 1', 'python')).toBeNull()
  await loadLanguages(['python'])
  expect(highlightVersion()).toBeGreaterThan(before)
  expect(highlight('x = 1', 'python')).toContain('<span')
})

it('GH-006: every language the format pane offers has its grammar kept with the app shell', async () => {
  const { KEPT_GRAMMARS } = await import('../../../../scripts/text-font-slices-plugin')
  const { bundledLanguagesInfo } = await import('shiki/langs')
  const { CODE_LANGUAGE_CHOICES } = await import('./code/highlight')
  for (const language of CODE_LANGUAGE_CHOICES) {
    const id = bundledLanguagesInfo.find(
      (entry) => entry.id === language || entry.aliases?.includes(language),
    )?.id
    expect(KEPT_GRAMMARS).toContain(id)
  }
})

it('FP-015: the format pane names each language as Shiki does, with its list fetched apart', async () => {
  const { codeLanguageName } = await import('./code/language-names')
  expect(codeLanguageName('cpp')).toBe('C++')
  expect(codeLanguageName('bash')).toBe(codeLanguageName('shellscript'))
  expect(codeLanguageName('not-a-language')).toBe('not-a-language')
})
