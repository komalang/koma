import { expect, it } from 'vitest'
import { readKomaTheme } from '../semantics/pages/koma-theme'
import { THEME_DECORATIONS, themeDecorationsOf } from './theme-decorations'

const BAND = '[box x=0 y=92% w=100% h=8% style="background-color: #1f2a5a":]'
const YELLOW = '[box x=88% y=92% w=4% h=8% style="background-color: #f5c400":]'
const theme = [
  '===',
  'title: Banded',
  '===',
  '+++',
  '---',
  'layout: cover',
  '---',
  '[title x=7% y=30% w=86% h=20%: Sample title]',
  '+++',
  '---',
  'layout: content',
  '---',
  '[title x=5% y=5% w=90% h=10%: Sample title]',
  BAND,
  '[main x=5% y=20% w=90% h=65%: Sample body]',
  YELLOW,
  '"""',
  'A note about the sample.',
  '"""',
  '',
].join('\n')

it('THM-016: elements that name no frame are the decorations of their layout, frames are not', () => {
  const read = readKomaTheme(theme)
  expect(read.problems).toEqual([])
  expect(read.komaLayouts.content).toEqual({ title: [5, 5, 90, 10], main: [5, 20, 90, 65] })
  const decorations = themeDecorationsOf(read.komaLayouts)
  // Only the content layout has any; its frames and its notes are not among them.
  expect(Object.keys(decorations)).toEqual(['content'])
  expect(decorations.content).toBe(`${BAND}\n\n${YELLOW}`)
  expect(decorations.content).not.toContain('Sample')
  expect(decorations.content).not.toContain('note')
})

it('THM-016: a theme without decorations carries none', () => {
  const read = readKomaTheme(theme.replace(`${BAND}\n`, '').replace(`${YELLOW}\n`, ''))
  expect(Object.hasOwn(read.komaLayouts, THEME_DECORATIONS)).toBe(false)
  expect(themeDecorationsOf(read.komaLayouts)).toEqual({})
})
