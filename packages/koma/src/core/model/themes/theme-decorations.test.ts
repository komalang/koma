import { expect, it } from 'vitest'
import { readKomaTheme } from '../../lang/semantics/pages/koma-theme'
import { textOf } from '../../lang/tree'
import { buildDeck } from '../deck'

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
  '[box x=0 y=92% w=100% h=8% style="background-color: #1f2a5a":]',
  '[main x=5% y=20% w=90% h=65%: Sample body]',
  '[box x=88% y=92% w=4% h=8% style="background-color: #f5c400":]',
  '',
].join('\n')

it('THM-016: pages of a decorated layout carry its decorations, apart from their own content', () => {
  const read = readKomaTheme(theme)
  const deck = buildDeck(
    '---\nlayout: cover\n---\n[title: Talk]\n+++\n---\nlayout: content\n---\n[title: Results]\n\nWords.\n',
    undefined,
    { komaLayouts: read.komaLayouts },
  )
  const [cover, content] = deck.slides
  expect(cover?.decorations).toBeUndefined()
  const drawn = content?.decorations
  expect(drawn?.boxes.map((box) => box.layout)).toEqual([
    { x: 0, y: 1080 * 0.92, w: 1920, h: 1080 * 0.08 },
    { x: 1920 * 0.88, y: 1080 * 0.92, w: 1920 * 0.04, h: 1080 * 0.08 },
  ])
  // The page's own boxes are its own: the decorations are not among them.
  expect(content?.content.boxes.map((box) => textOf(box.node))).toEqual(['Results'])
  // A theme document draws its decorations as its own elements, not again behind them.
  const own = buildDeck(theme, undefined, { komaLayouts: read.komaLayouts, themeDocument: true })
  expect(own.slides.some((slide) => slide.decorations)).toBe(false)
})
