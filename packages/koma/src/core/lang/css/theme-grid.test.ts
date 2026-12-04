import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { readKomaTheme } from '../semantics/pages/koma-theme'
import { readThemeGrids, THEME_GRID, themeGridsOf } from './theme-grid'
import { gridCss } from './theme-grid-css'

const theme = (name: string) =>
  readFileSync(join(__dirname, `../../themes/${name}/theme.koma`), 'utf8')

it('THM-023: a layout whose body has grid rows places the frames given a grid-row', () => {
  expect(
    readThemeGrids(
      '@layout content { page-body { grid-template-rows: 1fr 2fr; } title { grid-row: 1; } main { grid-row: 2; } }\n@layout cover { title { grid-row: 1; } }\npage-body { grid-template-rows: 1fr; }',
    ),
  ).toEqual({ content: ['title', 'main'] })
  expect(
    readThemeGrids(
      '@layout content { page-body { grid-template-rows: 1fr 2fr; } title { grid-row: 1; } body { grid-row: 2; } }',
    ),
  ).toEqual({ content: ['title', 'body'] })
  // A grid on the page itself is the former form: it lays out nothing (legacy-page-grid).
  expect(
    readThemeGrids(
      '@layout content { page { display: grid; grid-template-rows: 1fr 2fr; } title { grid-row: 1; } }',
    ),
  ).toEqual({})
})

it('THM-023: Default and Report lay out cover, section and content with grids and no stacks, Talk its cover', () => {
  for (const name of ['default', 'report']) {
    const source = theme(name)
    expect(source, name).not.toMatch(/^stacks:/m)
    const read = readKomaTheme(source)
    expect(read.problems, name).toEqual([])
    expect(themeGridsOf(read.komaLayouts), name).toEqual({
      cover: ['label', 'title', 'subtitle', 'authors', 'affiliations', 'date'],
      section: ['label', 'title', 'subtitle'],
      content: ['label', 'title', 'subtitle', 'main'],
    })
    expect(Object.hasOwn(read.komaLayouts, THEME_GRID)).toBe(true)
  }
  // Talk lays out its cover so; its section and content pages keep their samples.
  expect(themeGridsOf(readKomaTheme(theme('talk')).komaLayouts)).toEqual({
    cover: ['title', 'authors', 'affiliations', 'date'],
  })
})

it('THM-023: the generated rows end where the samples do, unwritten bottom frames taking no room', () => {
  const css = gridCss(
    'cover',
    [{ slot: 'title', y: 266, h: 266, unit: 'px' }],
    [
      { slot: 'authors', y: 862, h: 50, unit: 'px' },
      { slot: 'date', y: 966, h: 40, unit: 'px' },
    ],
  )
  // The leading row is the page's top padding, the closing one the footer band's room; the body's
  // rows lie between (THM-023, THM-024).
  expect(css).toContain('page { padding-top: 266px; }')
  expect(css).toContain(
    'page-body { grid-template-rows: minmax(266px,auto) minmax(0,1fr) auto auto; }',
  )
  expect(css).toContain(
    'page-footer { min-height: calc(var(--page-height,1080px) - 966px - 40px - var(--page-padding-bottom)); }',
  )
  expect(css).toContain('authors { grid-row: 3; min-height: 50px; }')
  expect(css).toContain('date { margin-block-start: 54px; grid-row: 4; min-height: 40px; }')
  // A share of the page is cut down as the browser cuts a position: of the page's height, which
  // the body's own `%` is not.
  const shares = gridCss('content', [{ slot: 'label', y: 4, h: 4, unit: '%' }], [])
  expect(shares).toContain(
    'page { --koma-g1: round(down,var(--page-height,1080px)*4/100,1px/64); padding-top: calc(var(--koma-g1)); }',
  )
  expect(shares).toContain('page-body { grid-template-rows: minmax(var(--koma-g1),auto); }')
  expect(shares).not.toMatch(/[^/]\d%/)
})

it('THM-023: stacks: is no longer read as a theme grid and is reported as an unknown setting', () => {
  const source =
    '===\ntitle: T\nstacks:\n  section: [label, title]\ncss: |\n  page { color: black; }\n===\n\n---\nlayout: section\n---\n\n[label x=5% y=34% w=90% h=4%: L]\n[title x=5% y=38% w=90% h=11%: T]\n'
  const read = readKomaTheme(source)
  expect(read.problems.join(' ')).toContain('unknown-setting')
  expect(themeGridsOf(read.komaLayouts)).toEqual({})
})

it('THM-023: a browser without CSS round() is given the same grid in plain lengths', () => {
  // Official themes: each grid layout is written again under @supports, with no round().
  for (const name of ['default', 'report', 'talk']) {
    const { css } = readKomaTheme(theme(name))
    const grids = Object.keys(readThemeGrids(css))
    const fallbacks = css.split('@supports not (height: round(down, 1px, 1px))').slice(1)
    expect(fallbacks.length, name).toBe(grids.length)
    for (const fallback of fallbacks) expect(fallback.split('\n}')[0], name).not.toContain('round(')
  }
  // A grid made from samples is so too.
  const css = gridCss('section', [{ slot: 'title', y: 38, h: 11, unit: '%' }], [])
  expect(css).toContain('round(down,var(--page-height,1080px)*38/100,1px/64)')
  expect(css).toContain(
    '@supports not (height: round(down, 1px, 1px)) {\n  @layout section {\n    page { padding-top: calc(calc(var(--page-height,1080px)*38/100)); }\n    page-body { grid-template-rows: minmax(calc(var(--page-height,1080px)*11/100),auto); }',
  )
  // The fallback is not read as another grid.
  expect(readThemeGrids(css)).toEqual({ section: ['title'] })
})

it('THM-022 THM-023: the official themes name their own variables --koma-*, none a deck could take', () => {
  for (const name of ['default', 'report', 'talk']) {
    const declared = [...readKomaTheme(theme(name)).css.matchAll(/(--[\w-]+)\s*:/g)].map(
      (m) => m[1] ?? '',
    )
    expect(
      declared.filter((v) => !v.startsWith('--koma-') && !v.startsWith('--koma-')),
      name,
    ).toEqual([])
  }
  const named = gridCss(
    'cover',
    [{ slot: 'title', y: 10, h: 10, unit: '%' }],
    [
      { slot: 'authors', y: 80, h: 5, unit: '%' },
      { slot: 'date', y: 90, h: 5, unit: '%' },
    ],
  )
  expect(named).not.toMatch(/--g\d/)
})
