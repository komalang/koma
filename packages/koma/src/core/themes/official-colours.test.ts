import { describe, expect, it } from 'vitest'
import { contrast } from '../../../../../tests/fixtures/contrast'
import { OFFICIAL_THEMES } from '../model/themes/official-themes'

// THM-001: every official theme holds its colours in the same set of values — the primary and the
// text on it, the accent (the primary), the line, the text (captions too), the quieter ink
// of labels and the cover's lesser lines (ink-2), the page number's grey and the soft tint — each its own.
// THM-014: no official theme draws a short rule over its cover's and section's subtitle.

/** Mix two #rrggbb colours in sRGB at ratio `p` (0..1) of `a` over `b`. */
function mixSrgb(a: string, b: string, p: number): string {
  const parse = (hex: string): [number, number, number] => [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ]
  const [r1, g1, b1] = parse(a)
  const [r2, g2, b2] = parse(b)
  return (
    '#' +
    [r1 * p + r2 * (1 - p), g1 * p + g2 * (1 - p), b1 * p + b2 * (1 - p)]
      .map((v) => Math.round(v).toString(16).padStart(2, '0'))
      .join('')
  )
}

/** The theme's colours, as its CSS writes them. */
function coloursOf(source: string) {
  const css = /css: \|\n([\s\S]*?)\n===/.exec(source)?.[1] ?? ''
  const page = /^\s*page \{([^}]*)\}/m.exec(css)?.[1] ?? ''
  const pick = (block: string, name: string) =>
    new RegExp(`(?:^|[\\s;{])${name}:\\s*(#[0-9a-f]{6})`, 'i').exec(block)?.[1] ?? ''
  const rule = (selector: string) =>
    new RegExp(`^\\s*${selector} \\{([^}]*)\\}`, 'm').exec(css)?.[1] ?? ''
  const primary = pick(page, '--koma-primary')
  const background = pick(page, 'background')
  return {
    primary,
    secondary: pick(page, '--koma-secondary'),
    line: pick(page, '--koma-line'),
    background,
    text: pick(page, 'color'),
    soft: primary && background ? mixSrgb(primary, background, 0.06) : '',
    caption: pick(page, '--koma-caption-color'),
    footnote: pick(page, '--koma-footnote-color'),
    muted: pick(page, '--koma-muted'),
    label: pick(rule('label'), 'color'),
    pageNumber: pick(rule('page-number'), 'color'),
    citation: pick(rule('box\\.citation'), 'color'),
    subtitle: rule('subtitle'),
    page,
    css,
  }
}

it('LANG-020: the official themes select the page with page { } and its number with page-number { }', () => {
  for (const [name, source] of Object.entries(OFFICIAL_THEMES)) {
    const css = /css: \|\n([\s\S]*?)\n===/.exec(source)?.[1] ?? ''
    expect(css, name).toMatch(/^\s*page \{/m)
    expect(css, name).toMatch(/^\s*page-number \{/m)
    expect(css, name).not.toMatch(/@page-number|@slide/)
  }
})

describe('THM-001: the official themes hold their colours alike', () => {
  for (const [name, source] of Object.entries(OFFICIAL_THEMES)) {
    const c = coloursOf(source)
    const primary = { default: '#24557a', talk: '#0f6b63', report: '#3b4754' }[name]
    it(`THM-001: ${name} sets every colour value`, () => {
      const { page: _page, css, label, subtitle, ...colours } = c
      for (const [key, value] of Object.entries(colours))
        expect(value, `${name} ${key}`).toMatch(/^#[0-9a-f]{6}$/i)
      expect(c.page).not.toMatch(/--koma-(?:accent|on-accent|soft|mark|tint-surface)\s*:/u)
      expect(c.primary.toLowerCase()).toBe(primary)
      expect(c.secondary.toLowerCase()).toBe('#c86d4a')
      expect(c.caption).toBe(c.text)
      expect(c.citation).toBe(c.muted)
      expect(c.footnote).toBe(c.muted)
      if (name === 'talk') expect(css).not.toMatch(/^[ \t]*(?:label|subtitle)\s*\{/m)
      else {
        expect(label).toBe(c.muted)
        expect(subtitle).toContain('color: var(--koma-primary)')
      }
    })

    it(`THM-001: ${name} reads at WCAG AA`, () => {
      expect(contrast(c.text, c.background)).toBeGreaterThanOrEqual(7)
      expect(contrast(c.muted, c.background)).toBeGreaterThanOrEqual(4.5)
      expect(contrast(c.muted, c.soft)).toBeGreaterThanOrEqual(4.5)
      expect(contrast(c.text, c.soft)).toBeGreaterThanOrEqual(4.5)
      expect(contrast(c.primary, c.background)).toBeGreaterThanOrEqual(4.5)
      expect(contrast('#ffffff', c.primary)).toBeGreaterThanOrEqual(4.5)
      // The page number is quieter than ink-2 yet apart from the page.
      expect(contrast(c.pageNumber, c.background)).toBeGreaterThanOrEqual(3)
      expect(contrast(c.pageNumber, c.background)).toBeLessThan(contrast(c.muted, c.background))
    })

    it(`THM-014, THM-008: ${name} draws no rule over the subtitle and sizes captions and citations by their frame`, () => {
      // No short rule over a cover's or a section's subtitle by default (2026-11-16).
      expect(c.css).not.toMatch(/--koma-heading-rule-/)
      expect(c.page).toMatch(/--koma-font-size:\s*\d+px;\s*font-size:\s*var\(--koma-font-size\);/)
      expect(c.css).toMatch(/^\s*figure \{ font-size: [\d.]+em; \}/m)
      if (name === 'report') expect(c.css).toMatch(/^\s*figure \{ font-size: 0\.85em; \}/m)
      else expect(c.css).toMatch(/^\s*figure \{ font-size: 0\.7em; \}/m)
      // No fixed size on tables, figures or citations, so a box's own size flows into them.
      expect(c.css).not.toMatch(
        /(?:^|\s)(?:table|figure|box\.citation)[^{]*\{[^}]*font-size:\s*\d+px/m,
      )
    })
  }
})

describe('THM-001, LYT-017: the official themes set one wide and one tight item gap', () => {
  for (const [name, source] of Object.entries(OFFICIAL_THEMES))
    it(`THM-001, LYT-017: ${name} writes both item gaps on the page, by the new names`, () => {
      const { page, css } = coloursOf(source)
      const wide = Number(/--koma-item-gap:\s*([\d.]+)em;/.exec(page)?.[1])
      const tight = Number(/--koma-item-gap-min:\s*([\d.]+)em;/.exec(page)?.[1])
      expect(wide, name).toBeGreaterThan(tight)
      expect(tight, name).toBeGreaterThan(0)
      if (name === 'report') {
        expect(wide).toBe(0.9)
        expect(tight).toBe(0.45)
      } else {
        expect(wide).toBe(0.8)
        expect(tight).toBe(0.35)
      }
      expect(css).not.toMatch(/--koma-list-item-gap/)
    })
})

describe('THM-001, LYT-017: the outline sets its items apart by the same pair, not its line height', () => {
  for (const [name, source] of Object.entries(OFFICIAL_THEMES))
    it(`THM-001, LYT-017: ${name}'s outline main gives a wide item gap and no line height`, () => {
      const outline = /@layout outline \{\s*main \{([^}]*)\}/.exec(coloursOf(source).css)?.[1] ?? ''
      expect(outline).toMatch(/--koma-item-gap:\s*[\d.]+em;/)
      expect(outline).not.toMatch(/line-height/)
    })
})

describe('THM-001: a theme that is not built in has one grey for weak text', () => {
  it('THM-001: slide.css gives footnotes one grey and muted text refers to it', async () => {
    const { readFile } = await import('node:fs/promises')
    const readCss = async (u: URL): Promise<string> => {
      const raw = await readFile(u, 'utf8')
      const parts = await Promise.all(
        [...raw.matchAll(/^\s*@import\s+["'](\.[^"']+)["'][^;]*;\s*$/gm)].map((m) =>
          readCss(new URL(m[1] ?? '', u)),
        ),
      )
      return parts.length ? parts.join('\n') : raw
    }
    const css = await readCss(new URL('../../render/slide.css', import.meta.url))
    const tokens = /^\.slide,\n\.slide-layer,\n\.slide-tokens \{([^}]*)\}/m.exec(css)?.[1] ?? ''
    expect(tokens).toMatch(/--koma-footnote-color: #595959;/)
    expect(tokens).toMatch(/--koma-muted: var\(--koma-footnote-color\);/)
    expect(tokens).toMatch(/--koma-label-color: #595959;/)
  })
})
