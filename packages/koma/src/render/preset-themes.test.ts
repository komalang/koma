import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { THEME_PADDING } from '../core/lang/semantics/pages/page-padding'
import { buildDeck } from '../core/model/deck'
import { readThemeFolder } from '../core/model/themes/theme-folder'

it('LANG-010, THM-011: the three Koma presets define four layouts and share one comparable example', () => {
  const names = ['default', 'talk', 'report'] as const
  for (const suffix of ['', '.ja']) {
    const docs = names.map((name) => readFileSync(`examples/presets/${name}${suffix}.koma`, 'utf8'))
    const comparable = (text: string) => text.replace(/^theme: [^\n]+$/m, 'theme: PRESET')
    expect(comparable(docs[0] ?? '')).toBe(comparable(docs[2] ?? ''))
    expect(docs[1]).not.toMatch(/^\[(?:label|subtitle)(?:\s|:)/m)
  }
  const layouts = names.map((name) => {
    const source = readFileSync(`packages/koma/src/core/themes/${name}/theme.koma`, 'utf8')
    const theme = readThemeFolder(`preset-${name}`, {
      text: new Map([['theme.koma', source]]),
      assets: new Map(),
    })
    if ('error' in theme) throw Error(theme.error)
    expect(theme.problems).toEqual([])
    expect(
      Object.keys(theme.komaLayouts).filter(
        (name) => name !== THEME_PADDING && !name.startsWith('@'),
      ),
    ).toEqual(['cover', 'section', 'content', 'outline'])
    return theme.komaLayouts
  })
  expect(layouts[0]?.content?.main).not.toEqual(layouts[1]?.content?.main)
  expect(layouts[0]?.cover).not.toEqual(layouts[2]?.cover)
})

it('THM-011 THM-014: Report preserves Standard slot order and relative type sizes', () => {
  const sheets = ['default', 'report'].map((name) => {
    const source = readFileSync(`packages/koma/src/core/themes/${name}/theme.koma`, 'utf8')
    const theme = readThemeFolder(name, {
      text: new Map([['theme.koma', source]]),
      assets: new Map(),
    })
    if ('error' in theme) throw Error(theme.error)
    const sizes = [...source.matchAll(/(?:^|\s)font-size: ([^;]+);/gm)].map((match) => match[1])
    return { slots: theme.komaLayouts, sizes }
  })
  const [standard, report] = sheets
  if (!standard || !report) throw Error('Missing comparison themes')
  for (const layout of ['cover', 'section', 'content', 'outline'] as const)
    expect(Object.keys(report.slots[layout] ?? {}), layout).toEqual(
      Object.keys(standard.slots[layout] ?? {}),
    )
  // Report keeps every font-size relative to --koma-font-size or em (no fixed px overrides).
  expect(report.sizes.length).toBeGreaterThanOrEqual(standard.sizes.length)
  for (const size of report.sizes) expect(size).not.toMatch(/\dpx\b/)
})

it('THM-011: each preset reads as the same six fictional pages in its language', () => {
  for (const name of ['default', 'talk', 'report'])
    for (const [suffix, title] of [
      ['', 'Comparing two sensors'],
      ['.ja', '2種類のセンサーを比べる'],
    ] as const) {
      const source = readFileSync(`examples/presets/${name}${suffix}.koma`, 'utf8')
      const deck = buildDeck(source)
      const page = (index: number) =>
        source.slice(deck.slides[index]?.from ?? 0, deck.slides[index]?.to ?? 0)
      expect(deck.slides, `${name}${suffix}`).toHaveLength(6)
      expect(page(0), `${name}${suffix}`).toContain(`[title: ${title}]`)
      expect(page(4), `${name}${suffix}`).toContain('](assets/signal.svg)')
    }
})

it('LANG-010, THM-011: the comparable example builds side-by-side pages from content and columns, not extra layouts', () => {
  for (const name of ['default', 'talk', 'report'])
    for (const suffix of ['', '.ja']) {
      const source = readFileSync(`examples/presets/${name}${suffix}.koma`, 'utf8')
      const deck = buildDeck(source)
      expect(deck.slides.map((page) => page.pageLayout)).toEqual([
        'cover',
        'section',
        'content',
        'content',
        'content',
        'content',
      ])
      for (const index of [3, 4]) {
        const page = source.slice(deck.slides[index]?.from ?? 0, deck.slides[index]?.to ?? 0)
        expect(page.match(/^ {2}\[col[ :]/gm), `${name}${suffix} page ${index + 1}`).toHaveLength(2)
      }
      expect(deck.findings.filter((finding) => finding.code === 'unknown-tag')).toEqual([])
    }
})
