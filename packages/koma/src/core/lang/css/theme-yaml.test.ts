import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { readKomaTheme } from '../semantics/pages/koma-theme'
import { THEME_PADDING } from '../semantics/pages/page-padding'
import { THEME_GRID } from './theme-grid'
import { readThemeDeclarations } from './theme-yaml'

const page = { width: 1000, height: 500 }

it('THM-011: positioned samples define the frames of their names; tags stay YAML declarations', () => {
  const source =
    '===\ntitle: Demo\ntags:\n  lab-theorem: {extends: box}\n===\n+++\n---\nlayout: pair\n---\n[lab-theorem slot=left x=10% y=20% w=40% h=60%: Example]\n+++\n---\nlayout: cover\n---\n[title x=0 y=10% w=900px h=20%: Example]\n'
  const parsed = readThemeDeclarations(source, page)
  expect(parsed.problems).toEqual([])
  expect(parsed.findings).toEqual([])
  expect(parsed.tags).toEqual({ 'lab-theorem': { extends: 'box' } })
  expect(parsed.layouts).toEqual({
    pair: { left: [10, 20, 40, 60] },
    cover: { title: [0, 10, 90, 20] },
  })
  expect(parsed.declaredLayouts).toEqual(['pair', 'cover'])
  // Sample text is a preview only: changing it defines nothing different.
  expect(readThemeDeclarations(source.replaceAll('Example', 'Other words'), page).layouts).toEqual(
    parsed.layouts,
  )
})

it('THM-011: a named sample without a position and size defines nothing and is shown where it is', () => {
  const source = '+++\n---\nlayout: pair\n---\n[title: Heading]\n[box slot=left x=5%: Partial]\n'
  const parsed = readThemeDeclarations(source, page)
  expect(parsed.layouts).toEqual({})
  expect(parsed.findings.map((f) => [f.code, f.detail, f.line])).toEqual([
    ['theme-slot-no-geometry', 'title', 5],
    ['theme-slot-no-geometry', 'left', 6],
  ])
  const first = parsed.findings[0]?.range
  expect(first && source.slice(first.from, first.to)).toBe('[title: Heading]')
  // A plain box names no frame, so it is decoration and needs no position.
  expect(
    readThemeDeclarations('+++\n---\nlayout: pair\n---\n[box: Note]\n', page).findings,
  ).toEqual([])
})

it('THM-011: the first definition of a frame wins and a second one is diagnosed', () => {
  const source =
    '+++\n---\nlayout: pair\n---\n[title x=1% y=2% w=30% h=4%: First]\n[box slot=title x=50% y=50% w=10% h=10%: Second]\n'
  const parsed = readThemeDeclarations(source, page)
  expect(parsed.layouts).toEqual({ pair: { title: [1, 2, 30, 4] } })
  expect(parsed.findings.map((f) => [f.code, f.detail, f.line])).toEqual([
    ['theme-slot-duplicate', 'title', 6],
  ])
})

it('THM-011: an old slots mapping is not read; it is kept and reported as an unknown setting', () => {
  const source =
    '+++\n---\nlayout: pair\nslots:\n  left: {x: 10%, y: 20%, w: 40%, h: 60%}\n---\n[box slot=left: Sample]\n'
  const theme = readKomaTheme(source)
  expect(theme.komaLayouts).toEqual({})
  expect(theme.problems.join(' ')).toContain('unknown-setting')
  expect(theme.problems.join(' ')).toContain('frame left needs a position and a size')
})

it('THM-011: units other than % and px, and non-positive sizes, define nothing', () => {
  const source =
    '+++\n---\nlayout: pair\n---\n[title x=0 y=0 w=0% h=20%: T]\n[label x=1mm y=0 w=5% h=5%: L]\n'
  const parsed = readThemeDeclarations(source, page)
  expect(parsed.layouts).toEqual({})
  expect(parsed.findings.map((f) => f.detail)).toEqual(['title', 'label'])
})

it('diagnoses unclosed settings and duplicate custom tag declarations without changing source', () => {
  expect(
    readThemeDeclarations('===\ntags:\n  lab-theorem: {extends: box}\n', page).problems.join(' '),
  ).toContain('unclosed settings')
  const source = '===\ntags:\n  lab-note: {extends: box}\n  lab-note: {extends: title}\n===\n'
  const parsed = readThemeDeclarations(source, page)
  expect(parsed.problems.some((problem) => /unique|duplicate/i.test(problem))).toBe(true)
  expect(Object.hasOwn(parsed.tags, 'lab-note')).toBe(false)
})

it('THM-011, THM-023: every official theme declares the frames in frames.golden.json', () => {
  const golden = JSON.parse(
    readFileSync(new URL('../../themes/frames.golden.json', import.meta.url), 'utf8'),
  ) as Record<string, unknown>
  for (const [name, frames] of Object.entries(golden)) {
    const theme = readKomaTheme(
      readFileSync(new URL(`../../themes/${name}/theme.koma`, import.meta.url), 'utf8'),
    )
    expect(theme.problems, name).toEqual([])
    // The theme's page padding is kept beside its frames; THM-011's tests check it.
    const {
      [THEME_PADDING]: _padding,
      [THEME_GRID]: _grid,
      ...layouts
    } = theme.komaLayouts as Record<string, unknown>
    expect(layouts, name).toEqual(frames)
    // Frame order matters too: a new page writes its slots in this order.
    expect(JSON.stringify(layouts), name).toBe(JSON.stringify(frames))
  }
})
