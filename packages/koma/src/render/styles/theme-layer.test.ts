import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { compileKomaStyle } from '../../core/model/koma-style'
import { compileAnimationSheets } from '../motion/animation-isolation'
import { inThemeLayer, THEME_LAYER } from './theme-layer'

describe('THM-021: theme CSS is drawn in the koma-theme layer, under the deck', () => {
  it('puts rules in the layer and leaves an empty sheet empty', () => {
    expect(THEME_LAYER).toBe('koma-theme')
    expect(inThemeLayer('.slide h1 { color: red }')).toBe(
      '@layer koma-theme {\n.slide h1 { color: red }\n}',
    )
    expect(inThemeLayer('')).toBe('')
    expect(inThemeLayer('  \n')).toBe('')
  })

  it('loads the built-in slide rules into the same layer', () => {
    const entry = readFileSync(new URL('../slide-layer.css', import.meta.url), 'utf8')
    const imports = [...entry.matchAll(/@import\s+"([^"]+)"\s+layer\(([^)]+)\)/g)]
    expect(imports.map((match) => [match[1], match[2]])).toEqual([['./slide.css', THEME_LAYER]])
  })

  it("layers a theme's isolated animations, never the deck's", () => {
    const keyframes = (name: string) =>
      `@keyframes ${name} { from { opacity: 0 } to { opacity: 1 } }`
    const { css, problems } = compileAnimationSheets([
      { text: `${keyframes('rise')}\nbox { animation: rise 1s }`, kind: 'theme', scope: 'demo' },
      { text: `${keyframes('fade')}\nbox { animation: fade 1s }`, kind: 'slide', scope: 'page-1' },
    ])
    expect(problems).toEqual([])
    expect(css.startsWith(`@layer ${THEME_LAYER} {\n`)).toBe(true)
    const end = css.indexOf('\n}\n')
    const [theme, deck] = [css.slice(0, end), css.slice(end + 3)]
    expect(theme).toContain('rise')
    expect(theme).not.toContain('fade')
    expect(deck).toContain('fade')
    expect(deck).not.toContain('@layer')
  })

  it('takes no @layer from a theme or a deck, so only Koma names the layers', () => {
    const source = '@layer koma-theme { box { color: red } }\nbox { color: blue }'
    for (const kind of ['slide', 'theme'] as const) {
      const compiled = compileKomaStyle(source, 'scope', kind)
      expect(compiled.css, kind).not.toContain('@layer')
      expect(
        compiled.problems.some((problem) => problem.includes('@layer')),
        kind,
      ).toBe(true)
    }
  })
})
