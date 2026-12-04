import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { OFFICIAL_THEMES } from '../core/model/themes/official-themes'
import { BUILT_IN_THEMES } from '../core/model/themes/theme'
import { readThemeFolder } from '../core/model/themes/theme-folder'
import { readBundledCss } from './read-css.test-util'

describe('built-in themes', () => {
  it('THM-001: each named theme is validated and scoped to its own slides', () => {
    for (const name of BUILT_IN_THEMES) {
      const theme = readThemeFolder(name, {
        text: new Map([['theme.koma', OFFICIAL_THEMES[name]]]),
        assets: new Map(),
      })
      if ('error' in theme) throw Error(theme.error)
      expect(theme.problems).toEqual([])
      expect(theme.css).toContain(`data-deck-theme="${name}"`)
    }
  })
})

describe('the theme contract (THM-001)', () => {
  const contract = readFileSync(new URL('../../../../docs/spec/themes.md', import.meta.url), 'utf8')
  const slideCss = readBundledCss(new URL('./slide.css', import.meta.url))
  it('THM-001: official themes use Koma selectors and direct CSS rather than per-element token APIs', () => {
    expect(contract).toContain('theorem#result.important')
    expect(contract).toContain('page {')
    for (const name of BUILT_IN_THEMES) {
      const source = readFileSync(
        new URL(`../core/themes/${name}/theme.koma`, import.meta.url),
        'utf8',
      )
      expect(source, name).toMatch(/^ {2}page \{/m)
      if (name === 'talk') expect(source, name).not.toContain('subtitle {')
      else expect(source, name).toContain('subtitle {')
      expect(source, name).not.toMatch(/--koma-(?:subtitle-color|h2-size|lead-size)\s*:/)
    }
  })

  it('THM-008: the built-in styles are drawn with the theme tokens', () => {
    for (const name of ['tint', 'fill', 'outline', 'bar', 'card']) {
      const rules = [
        ...slideCss.matchAll(
          new RegExp(
            `\\.slide :is\\(\\.box, \\.koma\\)[^{,]*\\.${name}\\b[^{,]*\\{([^}]*)\\}`,
            'g',
          ),
        ),
      ].map((match) => match[1] ?? '')
      expect(rules.length, name).toBeGreaterThan(0)
      expect(rules.join(''), name).toMatch(/var\(--(?:koma|shape)-/)
      for (const rule of rules) expect(rule, name).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(/i)
    }
  })
})
