import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CHART_PALETTE } from '../core/lang/css/chart-palette'
import { PUBLIC_VARIABLES } from '../core/lang/css/css-variables'
import { onRole } from '../core/lang/css/role-colours'
import { readText } from '../core/lang/text'
import { OFFICIAL_THEMES } from '../core/model/themes/official-themes'
import { readBundledCss } from './read-css.test-util'

const slideCss = readBundledCss(new URL('./slide.css', import.meta.url))
const chartCss = readFileSync(new URL('./chart/chart.css', import.meta.url), 'utf8')

describe('THM-026, THM-027, THM-028, THM-029, TBL-009: Colour Roles', () => {
  it('THM-022, THM-026: exposes role and chart variables while keeping legacy and table variables non-public', () => {
    expect(PUBLIC_VARIABLES).toContain('--koma-primary')
    expect(PUBLIC_VARIABLES).toContain('--koma-on-primary')
    expect(PUBLIC_VARIABLES).toContain('--koma-secondary')
    expect(PUBLIC_VARIABLES).toContain('--koma-on-secondary')
    for (let n = 1; n <= 6; n++) expect(PUBLIC_VARIABLES).toContain(`--koma-chart-${n}`)
    for (const removed of [
      '--koma-accent',
      '--koma-on-accent',
      '--koma-soft',
      '--koma-mark',
      '--koma-table-accent',
      '--koma-table-accent-width',
      '--koma-table-accent-header',
    ]) {
      expect(PUBLIC_VARIABLES).not.toContain(removed)
    }
  })

  it('LANG-004, TBL-009: keeps table .accent without flagging unknown-class', () => {
    const deck = [
      '+++',
      '',
      '[table .accent .striped .row-heads:',
      '  A, B',
      '  1, 2',
      ']',
      '',
    ].join('\n')
    expect(readText(deck).findings).toEqual([])
  })

  it('CHT-003, THM-026: keeps chart series --koma-chart-1..6 independent over the Okabe–Ito defaults', () => {
    for (let n = 1; n <= 6; n++) {
      expect(chartCss).toContain(`--chart-colour: var(--_koma-chart-${n});`)
      // The theme's own colour wins; the Okabe–Ito colour is only its fallback.
      expect(slideCss).toContain(
        `--_koma-chart-${n}: var(--koma-chart-${n}, #${CHART_PALETTE[n - 1]?.toLowerCase()});`,
      )
    }
    expect(CHART_PALETTE).toEqual(['0072B2', 'D55E00', '009E73', 'E69F00', 'CC79A7', '56B4E9'])
    // A single series' points take series one's colour like its bars and lines.
    expect(chartCss).toMatch(/\.chart-fill, \.chart-swatch\) \{\s*fill: var\(--chart-colour\);/u)
    expect(chartCss).not.toMatch(/data-series-count="1"/u)
    // Official themes leave the chart colours to the defaults.
    for (const [name, source] of Object.entries(OFFICIAL_THEMES))
      expect(source, name).not.toMatch(/--koma-chart-\d\s*:/u)
  })

  it('THM-001, THM-008, THM-026, THM-028: uses Phase 2 secondary bar/mark, 6% primary tint, and terracotta secondary in official themes', () => {
    // bar uses secondary (falling back to primary).
    expect(slideCss).toContain(
      'border-left: 6px solid var(--_koma-box-line, var(--koma-secondary, var(--koma-primary)));',
    )
    // mark mixes secondary 50% into the page background without a transparent gradient stop (AGE-1553).
    expect(slideCss).toMatch(
      /color-mix\(\s*in srgb,\s*var\(--koma-secondary, var\(--koma-primary\)\) 50%,\s*var\(--koma-background, #fff\)\s*\)/u,
    )
    expect(slideCss).toContain(
      'background-image: linear-gradient(var(--_koma-mark), var(--_koma-mark));',
    )
    expect(slideCss).toContain('background-size: 100% var(--koma-mark-height, 40%);')
    // tint mixes primary 6% into the page background.
    expect(slideCss).toContain(
      'color-mix(in srgb, var(--koma-primary) 6%, var(--koma-background, #fff))',
    )
    // Official themes declare no legacy variables, define the shared terracotta secondary, and drop --koma-tint-surface.
    for (const [name, source] of Object.entries(OFFICIAL_THEMES)) {
      const css = /css: \|\n([\s\S]*?)\n===/.exec(source)?.[1] ?? ''
      expect(css, name).not.toMatch(/--slide-|--koma-(?:accent|on-accent|soft|mark)\s*:/u)
      expect(css, name).toContain('--koma-secondary: #c86d4a;')
      expect(css, name).not.toContain('--koma-tint-surface')
      expect(css, name).toContain(
        'color-mix(in srgb, var(--koma-secondary, var(--koma-primary)) 50%, var(--koma-background, #fff))',
      )
      expect(css, name).not.toContain('linear-gradient(transparent')
    }
  })

  it('THM-008, THM-027: onRole selects white on dark primary and body ink on light primary', () => {
    expect(onRole([45, 40, 127], [22, 22, 29]).white).toBe(true)
    expect(onRole([242, 193, 78], [22, 22, 29]).white).toBe(false)
  })
})
