import { expect, it } from 'vitest'
import { readKomaTheme } from '../lang/semantics/pages/koma-theme'
import { text } from '../lang/tree'
import { buildDeck } from './deck'
import { resolvePage } from './koma-meaning'

it('keeps declared tag semantics separate from layout names and invalidates reused content', () => {
  const source = '[lab-heading: Hello]\n'
  const layouts = { content: { 'lab-heading': [0, 0, 100, 20] as const } }
  const unknown = buildDeck(source, undefined, { komaLayouts: layouts })
  expect(unknown.findings.some((finding) => finding.code === 'unknown-tag')).toBe(true)
  const declared = buildDeck(source, unknown, {
    komaLayouts: layouts,
    komaTags: { 'lab-heading': { extends: 'title' } },
  })
  expect(declared.findings.some((finding) => finding.code === 'unknown-tag')).toBe(false)
  const slide = declared.slides[0]
  if (!slide) throw new Error('expected a slide')
  const title = resolvePage(slide.content.root).title
  expect(title && text(title, 'name')).toBe('lab-heading')
  const removed = buildDeck(source, declared, { komaLayouts: layouts })
  expect(removed.findings.some((finding) => finding.code === 'unknown-tag')).toBe(true)
  const removedSlide = removed.slides[0]
  if (!removedSlide) throw new Error('expected a slide')
  expect(resolvePage(removedSlide.content.root).title).toBeUndefined()
})

it('THM-011: treats tags as declarations only when editing a theme document; slots is not one', () => {
  const source =
    '===\ntags: {lab-theorem: {extends: box}}\n===\n+++\n---\nlayout: pair\nslots: {left: {x: 0%, y: 0%, w: 50%, h: 50%}}\nfuture: keep\n---\n[lab-theorem slot=left x=0% y=0% w=50% h=50%: Example]\n[title: Unplaced sample]\n'
  const theme = readKomaTheme(source)
  const deck = buildDeck(source, undefined, {
    themeDocument: true,
    komaLayouts: theme.komaLayouts,
    komaTags: theme.komaTags,
  })
  expect(
    deck.findings
      .filter((finding) => finding.code === 'unknown-setting')
      .map((finding) => finding.detail),
  ).toEqual(['slots', 'future'])
  expect(theme.komaLayouts).toEqual({ pair: { left: [0, 0, 50, 50] } })
  // The theme document shows which sample defines no frame, where it is written.
  const unplaced = deck.findings.find((finding) => finding.code === 'theme-slot-no-geometry')
  expect(unplaced?.range && source.slice(unplaced.range.from, unplaced.range.to)).toBe(
    '[title: Unplaced sample]',
  )
  const ordinary = buildDeck(source, undefined)
  expect(ordinary.findings.some((finding) => finding.code === 'theme-slot-no-geometry')).toBe(false)
  expect(
    ordinary.findings
      .filter((finding) => finding.code === 'unknown-setting')
      .map((finding) => finding.detail),
  ).toEqual(['tags', 'slots', 'future'])
})
