import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../format'
import { withPageGridMigration } from '../format/page-grid-migration'
import { readKomaTheme } from '../semantics/pages/koma-theme'
import { readText } from '../text'
import { readDeckCss } from './deck-css'
import { legacyPageGrids } from './legacy-page-grid'
import { readThemeGrids } from './theme-grid'

const deck = (css: string) =>
  `===\ntitle: T\ncss: |\n${css.replace(/^/gm, '  ')}\n===\n\n[title: Hello]\n`
const theme = (name: string) =>
  readFileSync(join(__dirname, `../../themes/${name}/theme.koma`), 'utf8')
const formatted = (text: string) =>
  applyChanges(text, withPageGridMigration(text, undefined, true, formatKoma).changes)

it('THM-023: a grid written on page is said as legacy-page-grid, at its rule', () => {
  const text = deck(
    '@layout content {\n  page { display: grid; grid-template-rows: 1fr; color: red; }\n}',
  )
  const found = readText(text).findings.filter((f) => f.code === 'legacy-page-grid')
  expect(found).toHaveLength(1)
  expect(found[0]).toMatchObject({
    level: 'warning',
    line: 5,
    detail: '@layout content page { display, grid-template-rows }',
  })
  expect(text.slice(found[0]?.range?.from, found[0]?.range?.to)).toMatch(/^page \{.*\}$/)
  expect(legacyPageGrids('page { color: red } page-body { grid-template-rows: 1fr }')).toEqual([])
})

it('THM-023: koma format --write writes a page grid for the body, so its frames stay where they were', () => {
  const text = deck(
    [
      '@layout content {',
      '  page { --x: 1px; display: grid; grid-template-rows: 40px minmax(40px,auto) minmax(0,1fr) calc(100% - 900px); }',
      '  title { grid-row: 2; }',
      '  main { grid-row: 3 / 4; }',
      '}',
      '@layout section {',
      '  page { display: grid; grid-template-rows: minmax(0,1fr) auto calc(100% - 500px); }',
      '  title { grid-row: 2; }',
      '  subtitle { grid-row: 3; }',
      '}',
      '@layout cover {',
      '  page { display: grid; grid-template-rows: round(down,4%,1px/64) auto; }',
      '  title { grid-row: 2; }',
      '}',
    ].join('\n'),
  )
  const out = formatted(text)
  // The leading row is the layout's top padding, the closing row the footer band's room, and
  // the frames' rows follow (THM-024).
  expect(out).toContain(
    [
      '    page { --x: 1px; padding-top: 40px; }',
      '    page-body { grid-template-rows: minmax(40px,auto) minmax(0,1fr); }',
      '    page-footer { min-height: calc(var(--page-height,1080px) - 900px - var(--page-padding-bottom)); }',
      '    title { grid-row: 1; }',
      '    main { grid-row: 2 / 3; }',
    ].join('\n'),
  )
  // A closing row that holds a frame ends at the body's bottom.
  expect(out).toContain(
    '    page-body { grid-template-rows: minmax(0,1fr) auto calc(var(--page-height,1080px) - var(--page-padding-bottom) - var(--koma-footer-min) - 500px); }',
  )
  // A share of the page stays a share of the page, which the body's own `%` is not.
  expect(out).toContain('page { padding-top: round(down,var(--page-height,1080px)*4/100,1px/64); }')
  expect(readText(out).findings.filter((f) => f.code === 'legacy-page-grid')).toEqual([])
  const piece = readDeckCss(out).pieces[0]
  expect(readThemeGrids(piece?.kind === 'inline' ? piece.css : '')).toEqual({
    content: ['title', 'main'],
    section: ['title', 'subtitle'],
    cover: ['title'],
  })
  // Formatting it again changes nothing, and plain koma format leaves the grid as written.
  expect(formatted(out)).toBe(out)
  expect(applyChanges(text, formatKoma(text).changes)).toBe(text)
})

it('THM-023: the official themes write their grids on page-body, none on page', () => {
  for (const name of ['default', 'report', 'talk']) {
    const source = theme(name)
    expect(legacyPageGrids(readKomaTheme(source).css), name).toEqual([])
    expect(formatted(source), name).toBe(source)
  }
})
