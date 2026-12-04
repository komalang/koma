import { expect, it } from 'vitest'
import { MAX_CSS_TEXT, parseKomaCss } from '../core/lang/css/css-syntax'
import { readThemeFolder } from '../core/model/themes/theme-folder'
import { isAnimationFreeTheme } from './styles/scoped-styles'

/** A font the theme holds, as the export page is given it: written out as a data URL. */
const font = (characters: number) => `data:font/woff2;base64,${'AbC+/9'.repeat(characters / 6)}`

it('THM-013: a theme whose fonts make its CSS longer than 16 MiB is read at once, not forever', () => {
  const theme = [
    '===',
    'title: Fictional serif',
    'css: |',
    '  @font-face { font-family: "Fictional Serif"; src: url("./serif-400.woff2") format("woff2"); font-weight: 400; }',
    '  @font-face { font-family: "Fictional Serif"; src: url("./serif-700.woff2") format("woff2"); font-weight: 700; }',
    '  title { font-family: "Fictional Serif", serif; }',
    '  box.note { color: #333333; }',
    '===',
  ].join('\n')
  const read = readThemeFolder('fictional', {
    localOnly: true,
    text: new Map([['theme.koma', theme]]),
    assets: new Map([
      ['serif-400.woff2', font(9_000_000)],
      ['serif-700.woff2', font(9_000_000)],
    ]),
  })
  if ('error' in read) throw Error(read.error)
  expect(read.problems).toEqual([])
  expect(read.css.length).toBeGreaterThan(MAX_CSS_TEXT)
  const started = performance.now()
  // The fonts say nothing of animations: the theme is read as animation-free.
  expect(isAnimationFreeTheme(read.css)).toBe(true)
  expect(isAnimationFreeTheme(`${read.css}@keyframes spin{to{opacity:0}}`)).toBe(false)
  // Longer CSS than the parser reads right is refused at once with a reason.
  expect(() => parseKomaCss(read.css)).toThrow(/more than the 16777215/)
  expect(performance.now() - started).toBeLessThan(20_000)
}, 60_000)
