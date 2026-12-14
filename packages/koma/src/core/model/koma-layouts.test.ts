import { describe, expect, it } from 'vitest'
import type { CustomKomaLayouts } from '../lang/semantics/pages/koma-layouts'
import { nodes, text, walk } from '../lang/tree'
import { buildDeck } from './deck'
import { buildKomaDeck as buildResolvedKomaDeck } from './deck-build'
import { resolvePage } from './koma-meaning'

const layouts: CustomKomaLayouts = {
  dashboard: { title: [4, 5, 92, 10], 'lab-metric': [4, 25, 42, 55], body: [52, 25, 44, 55] },
}
const tags = { 'lab-metric': { extends: 'box' } }
const buildKomaDeck = (
  source: string,
  previous?: import('./deck').Document,
  context?: CustomKomaLayouts,
) => buildResolvedKomaDeck(source, previous, context, context ? tags : undefined)
// The first page's settings need no leading +++ (LANG-020).
const source = (body: string) => `---\nlayout: dashboard\n---\n${body}\n`

describe('custom Koma layout model context', () => {
  it('LANG-010, LANG-014: switching away from a named field preserves its visible flow and image with a diagnostic', () => {
    const src = source('[lab-metric: ![A chart](chart.svg)]\n[title: Title]')
    const first = buildKomaDeck(src, undefined, layouts)
    const changed = src.replace('layout: dashboard', 'layout: content')
    const next = buildKomaDeck(changed, first, layouts)
    expect(next.findings).toContainEqual({
      level: 'warning',
      code: 'slot-not-in-layout',
      line: 4,
      detail: 'content>lab-metric',
    })
    const slide = next.slides[0]
    expect(slide?.content.text).toBe(changed.slice(slide?.from))
    expect(slide?.content.flow).toHaveLength(1)
    expect(slide?.content.flow[0]?.node && text(slide.content.flow[0].node, 'name')).toBe(
      'lab-metric',
    )
    const images: string[] = []
    if (slide)
      walk(slide.content.root, (n) => {
        if (n.head === 'img') images.push(text(n, 'src') ?? '')
        return undefined
      })
    expect(images).toEqual(['chart.svg'])
  })
  it('RND-014, LANG-014: built-in theme frame changes invalidate cache and mixed-flow fallback ignores them', () => {
    const src = '+++\n---\nlayout: content\n---\n[title: Actual title]\n[main: Actual body]\n'
    const definitions = {
      content: {
        title: [1, 2, 30, 40] as const,
        body: [40, 45, 50, 50] as const,
        'lab-metric': [2, 3, 20, 20] as const,
      },
    }
    const first = buildKomaDeck(src)
    const themed = buildKomaDeck(src, first, definitions)
    expect(themed.slides[0]?.content).not.toBe(first.slides[0]?.content)
    expect(themed.slides[0]?.content.boxes[0]?.layout).toEqual({ x: 19.2, y: 21.6, w: 576, h: 432 })
    expect(themed.slides[0]?.content.text).toBe(first.slides[0]?.content.text)
    expect(themed.slides[0]?.komaSlots).toEqual(['title', 'body', 'lab-metric'])
    const mixed =
      '+++\n---\nlayout: content\n---\n[box: Before]\n[lab-metric: Keep]\n[box: After]\n'
    const plain = buildKomaDeck(mixed)
    const fallback = buildKomaDeck(mixed, undefined, definitions)
    expect(fallback.findings.some((f) => f.code === 'custom-layout-unresolved')).toBe(true)
    expect(fallback.slides[0]?.content.text).toBe(plain.slides[0]?.content.text)
    expect(plain.findings.some((finding) => finding.code === 'unknown-tag')).toBe(true)
    expect(fallback.findings.some((finding) => finding.code === 'unknown-tag')).toBe(false)
    expect(fallback.slides[0]?.komaSlots).toEqual(plain.slides[0]?.komaSlots)
  })
  it('RND-014, LANG-014: changed or removed slot definitions re-resolve without losing source or images', () => {
    const src = source('[lab-metric: ![A chart](chart.svg)]\n[title: Title]')
    const first = buildKomaDeck(src, undefined, layouts)
    const mutable = {
      dashboard: {
        title: [4, 5, 92, 10] as const,
        'lab-metric': [1, 2, 30, 40] as [number, number, number, number],
      },
    }
    const second = buildKomaDeck(src, first, mutable)
    mutable.dashboard['lab-metric'][0] = 15
    const third = buildKomaDeck(src, second, mutable)
    expect(third.slides[0]?.content).not.toBe(second.slides[0]?.content)
    expect(
      third.slides[0]?.content.boxes.find((b) => b.koma?.slot === 'lab-metric')?.layout.x,
    ).toBe(288)
    const removed = buildKomaDeck(src, third, { dashboard: { title: [4, 5, 92, 10] } })
    expect(removed.findings.some((f) => f.code === 'unknown-tag')).toBe(false)
    for (const deck of [first, second, third, removed]) {
      const slide = deck.slides[0]
      expect(slide?.content.text).toBe(src.slice(slide?.from))
      expect(slide?.content.text).toContain('![A chart](chart.svg)')
      const imagePaths: string[] = []
      if (slide)
        walk(slide.content.root, (n) => {
          if (n.head === 'img') imagePaths.push(text(n, 'src') ?? '')
          return undefined
        })
      expect(imagePaths).toEqual(['chart.svg'])
    }
  })

  it('RND-014, LANG-010: cache keys include definition values and buildDeck forwards context', () => {
    const src = source('[lab-metric: Value]\n[title: T]')
    const first = buildKomaDeck(src, undefined, layouts)
    const equal = buildDeck(src, first, {
      komaLayouts: structuredClone(layouts),
      komaTags: tags,
    })
    expect(equal.slides[0]?.content).toBe(first.slides[0]?.content)
    const changed = { dashboard: { ...layouts.dashboard, 'lab-metric': [10, 20, 30, 40] as const } }
    const next = buildKomaDeck(src, equal, changed)
    expect(next.slides[0]?.content).not.toBe(first.slides[0]?.content)
    expect(
      next.slides[0]?.content.boxes.find((b) => b.koma?.slot === 'lab-metric')?.layout,
    ).toEqual({
      x: 192,
      y: 216,
      w: 576,
      h: 432,
    })
    expect(next.slides[0]?.komaSlots).toEqual(['title', 'lab-metric', 'body'])
    const removed = buildKomaDeck(src, next)
    expect(removed.slides[0]?.content).not.toBe(next.slides[0]?.content)
    expect(removed.findings.some((f) => f.code === 'unknown-layout')).toBe(true)
    expect(src).toContain('[lab-metric: Value]')
  })

  it('LANG-017: a custom field stays generic and source order does not change title meaning', () => {
    const deck = buildKomaDeck(
      source('[lab-metric #title .title: Metric]\n[title: Title]'),
      undefined,
      layouts,
    )
    const page = deck.slides[0]?.content.root
    if (!page) throw Error('Missing page')
    const metric = nodes(page).find((n) => text(n, 'name') === 'lab-metric')
    if (!metric) throw Error('Missing lab-metric')
    expect(resolvePage(page).parts.get(metric)).toBeUndefined()
    expect(text(resolvePage(page).title ?? metric, 'name')).toBe('title')
    expect(nodes(page).map((n) => text(n, 'name'))).toEqual(['lab-metric', 'title'])
  })
})
