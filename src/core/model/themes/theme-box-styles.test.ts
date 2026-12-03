import { expect, it } from 'vitest'
import { readKomaTheme } from '../../lang/semantics/pages/koma-theme'
import { buildDeck } from '../deck'
import { readThemeFolder } from './theme-folder'

const THEME = [
  '===',
  'title: Harbour',
  'boxStyles:',
  '  quote: Quote',
  '  side-note: Side note',
  'css: |',
  '  .quote { border-left: 4px solid var(--koma-line) }',
  '===',
  '',
].join('\n')

it('THM-025: a theme document names its box styles in boxStyles, as pageStyles names page styles', () => {
  const read = readKomaTheme(THEME)
  expect(read.problems).toEqual([])
  expect(read.boxStyles).toEqual([
    { name: 'quote', label: 'Quote' },
    { name: 'side-note', label: 'Side note' },
  ])
  // The folder theme it makes offers them in the format pane (THM-008).
  const folder = readThemeFolder('harbour', {
    text: new Map([['theme.koma', THEME]]),
    assets: new Map(),
  })
  if ('error' in folder) throw Error(folder.error)
  expect(folder.problems).toEqual([])
  expect(folder.boxStyles).toEqual(read.boxStyles)
  // Checking the theme document itself reports no unknown setting either.
  const deck = buildDeck(THEME, undefined, { themeDocument: true })
  expect(deck.findings.map((finding) => finding.code)).not.toContain('unknown-setting')
})

it('THM-025: a box style that is not a class or has no name to show is reported, not offered', () => {
  const read = readKomaTheme(THEME.replace('  side-note: Side note', '  "1st": First\n  empty: ""'))
  expect(read.boxStyles).toEqual([{ name: 'quote', label: 'Quote' }])
  expect(read.problems.join(' ')).toContain('boxStyles: invalid class 1st')
  expect(read.problems.join(' ')).toContain('boxStyles: empty needs a name to show')
  expect(readKomaTheme('===\nboxStyles: [quote]\n===\n').problems.join(' ')).toContain(
    'boxStyles must be a mapping',
  )
})
