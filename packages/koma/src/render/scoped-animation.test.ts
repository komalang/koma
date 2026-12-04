import { expect, it } from 'vitest'
import { buildDeck } from '../core/model/deck'
import {
  hasScopedKeyframes,
  isAnimationFreeTheme,
  scopedStyleProblems,
  scopedStyles,
} from './styles/scoped-styles'

const CSS = 'css: |\n  @keyframes pulse {to{opacity:.4}}\n  title{animation:pulse 1s forwards}\n'

it('LANG-020: isolates the document keyframe name for each page without page CSS', () => {
  const source = `===\n${CSS}===\n[title: One]
+++
[title: Two]
`
  const deck = buildDeck(source, undefined)
  const first = deck.slides[0]
  const second = deck.slides[1]
  if (!first || !second) throw Error('missing pages')
  expect(scopedStyleProblems(deck)).toEqual([])
  const firstCss = scopedStyles(first)
  const secondCss = scopedStyles(second)
  const name = /@keyframes (koma-[\w-]+)/
  expect(firstCss.match(name)?.[1]).toBeDefined()
  expect(secondCss.match(name)?.[1]).toBeDefined()
  expect(firstCss.match(name)?.[1]).not.toBe(secondCss.match(name)?.[1])
  for (const css of [firstCss, secondCss]) expect(css.match(/@keyframes /g)).toHaveLength(1)
})

it('reports variable animation names and external themes without applying partial sheets', () => {
  const variable = buildDeck(
    '===\ncss: |\n  @keyframes pulse{to{opacity:.5}}\n  title{animation:var(--motion)}\n===\n[title: A]\n',
    undefined,
    {},
  )
  expect(scopedStyleProblems(variable).join(' ')).toContain('Dynamic animation names')
  expect(
    scopedStyles(variable.slides[0] as NonNullable<(typeof variable.slides)[0]>),
  ).not.toContain('@keyframes')
  const external = buildDeck(
    `===\ntheme: ./themes/other/theme.koma\n${CSS}===\n[title: A]\n`,
    undefined,
    {},
  )
  expect(scopedStyleProblems(external).join(' ')).toContain('external theme')
})

it('admits a resolved animation-free theme only for its exact reference', () => {
  const source = `===\ntheme: ./themes/other/theme.koma\n${CSS}===\n[title: A]\n`
  const resolved = buildDeck(source, undefined, {
    animationFreeTheme: 'themes/other/theme.koma',
  })
  expect(scopedStyleProblems(resolved)).toEqual([])
  const first = resolved.slides[0]
  if (!first) throw Error('missing page')
  expect(scopedStyles(first)).toContain('@keyframes koma-')
  const changed = buildDeck(source, resolved, {
    animationFreeTheme: 'themes/different/theme.koma',
  })
  expect(scopedStyleProblems(changed).join(' ')).toContain('external theme')
})

it('never treats an animated, resetting or unreadable theme as animation-free', () => {
  expect(isAnimationFreeTheme('.slide .koma {color:red;--ink: blue}')).toBe(true)
  for (const css of [
    '@keyframes pulse{to{opacity:1}}',
    '.koma{animation-name:var(--motion)}',
    '.koma{all:unset}',
    String.raw`.koma{\61 nimation:pulse 1s}`,
    '.koma{animation:}',
  ])
    expect(isAnimationFreeTheme(css), css).toBe(false)
})

it('does not mistake comments and strings for keyframe rules', () => {
  const deck = buildDeck(
    '===\ncss: |\n  /* @keyframes fake {} */\n  page { --note: "@keyframes fake" }\n===\n[title: A]\n',
    undefined,
    {},
  )
  const slide = deck.slides[0]
  if (!slide) throw Error('missing page')
  expect(hasScopedKeyframes(slide)).toBe(false)
  expect(scopedStyleProblems(deck)).toEqual([])
})

it('applies the same namespace rules to escaped CSS identifiers', () => {
  const css = String.raw`@\6b eyframes pulse{to{opacity:1}} title{\61 nimation:pulse 1s}`
  const deck = buildDeck(
    `===\ncss: |\n  ${css.replaceAll('\n', '\n  ')}\n===\n[title: A]\n`,
    undefined,
  )
  const slide = deck.slides[0]
  if (!slide) throw Error('missing page')
  expect(hasScopedKeyframes(slide)).toBe(true)
  expect(scopedStyleProblems(deck)).toEqual([])
  expect(scopedStyles(slide).match(/koma-koma-css-[\w-]+/g)?.length).toBeGreaterThanOrEqual(2)
})
