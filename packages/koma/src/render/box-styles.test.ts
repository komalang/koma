// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { contrast, hexChannels } from '../../../../tests/fixtures/contrast'
import { calloutMarkerKind, isMarker } from '../core/lang/semantics/elements/marker'
import { buildDeck } from '../core/model/deck'
import { OFFICIAL_THEMES } from '../core/model/themes/official-themes'
import { readBundledCss } from './read-css.test-util'
import { renderSlide } from './slide'

const css = readBundledCss('packages/koma/src/render/slide.css')

const drawn = (source: string) => {
  const deck = buildDeck(source, undefined)
  const slide = deck.slides[0]
  if (!slide) throw new Error('Expected a slide')
  const host = document.createElement('div')
  host.innerHTML = renderSlide(slide)
  return { host, findings: deck.findings }
}

describe("THM-008: the six styles and a callout's marker", () => {
  it('THM-008: the styles are none, tint, fill, outline, bar and card, and the old roles are gone', () => {
    for (const style of ['tint', 'fill', 'outline', 'bar', 'card'])
      expect(css).toMatch(new RegExp(`\\.${style}\\b`))
    for (const role of ['key', 'note', 'caution', 'panel'])
      expect(css).not.toMatch(new RegExp(`\\.${role}\\b`))
  })

  it('THM-008, THM-026: bar lines the left side only in secondary and tints from the line colour', () => {
    const bar = /\.slide :is\(\.box, \.koma\)\.bar \{([^}]*)\}/.exec(css)?.[1]
    expect(bar).toContain(
      'border-left: 6px solid var(--_koma-box-line, var(--koma-secondary, var(--koma-primary)))',
    )
    for (const side of ['top', 'right', 'bottom'])
      expect(bar).toContain(`border-${side}-style: none !important`)
    expect(css).toMatch(
      /\.bar:not\(\.shape\) \{[^}]*color-mix\(\s*in srgb,\s*var\(--_koma-box-line, var\(--koma-secondary, var\(--koma-primary\)\)\) 8%/u,
    )
  })

  it('THM-008: a bullet is one symbol or emoji, or none', () => {
    for (const ok of ['✔', '★', '💡', '👍🏽', '🇯🇵', '!', 'none']) expect(isMarker(ok)).toBe(true)
    for (const bad of ['', ' ', 'ab', '✔✔', 'icon', '1.']) expect(isMarker(bad)).toBe(false)
  })

  it("LANG-028: a callout's marker is a symbol, a short text or none; an empty one says bad-value and draws the default", () => {
    expect(calloutMarkerKind('✔')).toBe('symbol')
    expect(calloutMarkerKind('👍🏽')).toBe('symbol')
    expect(calloutMarkerKind('代償')).toBe('text')
    expect(calloutMarkerKind('例')).toBe('text')
    expect(calloutMarkerKind('1')).toBe('text')
    expect(calloutMarkerKind('次の 課題')).toBe('text')
    expect(calloutMarkerKind('none')).toBe('none')
    expect(calloutMarkerKind('')).toBeUndefined()
    expect(calloutMarkerKind('a\nb')).toBeUndefined()
    const { host, findings } = drawn('[callout marker="": Text]\n')
    expect(findings).toContainEqual(
      expect.objectContaining({ code: 'bad-value', detail: 'marker' }),
    )
    const callout = host.querySelector('[data-tag="callout"]')
    expect(callout?.getAttribute('data-marker')).toBe('symbol')
    expect(callout?.getAttribute('style')).toContain('--koma-marker:"💡"')
  })

  it('LANG-028: a callout carries its marker and its kind, the default 💡 when none is written', () => {
    const marked = drawn('[callout marker="✔": Conclusion]\n').host.querySelector<HTMLElement>(
      '[data-tag="callout"]',
    )
    expect(marked?.getAttribute('data-marker')).toBe('symbol')
    expect(marked?.getAttribute('style')).toContain('--koma-marker:"✔"')
    expect(marked?.getAttribute('style')).not.toContain('--koma-marker-width')
    const plain = drawn('[callout: Tip]\n')
    expect(plain.findings).toEqual([])
    expect(plain.host.querySelector('[data-tag="callout"]')?.getAttribute('style')).toContain(
      '--koma-marker:"💡"',
    )
    const quoted = drawn('[callout marker="\\"": Quote]\n').host.querySelector<HTMLElement>(
      '[data-tag="callout"]',
    )
    expect(quoted?.getAttribute('style')).toContain('--koma-marker:"\\""')
  })

  it('LANG-028: a text marker is drawn as the default 💡 and said with text-marker', () => {
    const { host, findings } = drawn('[callout marker="代償": Text]\n')
    const worded = host.querySelector<HTMLElement>('[data-tag="callout"]')
    expect(worded?.getAttribute('data-marker')).toBe('symbol')
    expect(worded?.getAttribute('style')).toContain('--koma-marker:"💡"')
    expect(findings).toContainEqual(
      expect.objectContaining({ code: 'text-marker', detail: '代償' }),
    )
  })

  it('LANG-028: marker=none draws no marker and leaves no column, and the callout stays soft', () => {
    const callout = drawn('[callout marker=none: Text]\n').host.querySelector<HTMLElement>(
      '[data-tag="callout"]',
    )
    expect(callout?.hasAttribute('data-marker')).toBe(false)
    expect(callout?.getAttribute('style') ?? '').not.toContain('--koma-marker')
    expect(css).toMatch(/\[data-tag="callout"\]:not\(\.fill, \.outline, \.bar, \.card\)/)
  })

  it("LANG-028: every marker column is the symbol's, so callouts written one after another line up", () => {
    const callouts = drawn(
      '[main:\n  [callout marker="⚠": A]\n  [callout marker="📌": B]\n]\n',
    ).host
    for (const callout of callouts.querySelectorAll<HTMLElement>('[data-tag="callout"]'))
      expect(callout.getAttribute('style') ?? '').not.toContain('--koma-marker-width')
    expect(css).toMatch(/\[data-marker="symbol"\] \{\s*--koma-marker-width: 1\.25em;/)
  })

  it('LANG-028: badge is an ordinary class with no look of its own, and marker= or badge on a box is kept, draws nothing and says nothing', () => {
    const tag = drawn('[callout .badge marker="⚠": Text]\n')
    expect(tag.findings).toEqual([])
    expect(css).not.toMatch(/\.badge/)
    for (const value of ['"✔"', 'ab', 'none']) {
      const { host, findings } = drawn(`[box .badge marker=${value}: Text]\n`)
      expect(findings).toEqual([])
      const box = host.querySelector<HTMLElement>('[data-tag="box"]')
      expect(box?.hasAttribute('data-marker')).toBe(false)
      expect(box?.getAttribute('style') ?? '').not.toContain('--koma-marker')
    }
  })

  it('THM-008: authored line and fill pass their inputs to drawing', () => {
    const box = (source: string) =>
      drawn(source).host.querySelector<HTMLElement>('[data-tag="box"]')?.getAttribute('style') ?? ''
    expect(box('[box .bar style="border-color: #dc2626": Text]\n')).toContain(
      '--_koma-box-line:#dc2626',
    )
    expect(box('[box .fill style="background-color: #fde68a": Text]\n')).toContain(
      '--_koma-box-own-fill:1',
    )
    expect(
      box('[box .fill style="background-color: #fde68a; color: #ff0000": Text]\n'),
    ).not.toContain('--_koma-box-own-fill')
    expect(box('[box .tint style="background-color: #fde68a": Text]\n')).not.toContain(
      '--_koma-box-own-fill',
    )
  })
})

const mix = (top: number[], bottom: number[], amount: number) =>
  top.map((c, k) => c * amount + (bottom[k] ?? 0) * (1 - amount))

describe('THM-008: every official theme letters each style at 4.5:1 or more', () => {
  for (const [name, source] of Object.entries(OFFICIAL_THEMES)) {
    const slide = /(?:^|\n)\s*page\s*\{([^}]*)\}/.exec(source)?.[1] ?? ''
    const primary = hexChannels(/--koma-primary:\s*(#[0-9a-f]{6})/iu.exec(slide)?.[1] ?? '')
    const text = hexChannels(/(?:^|[\s;])color:\s*(#[0-9a-f]{6})/i.exec(slide)?.[1] ?? '#000000')
    const page = hexChannels(/background:\s*(#[0-9a-f]{6})/i.exec(slide)?.[1] ?? '#ffffff')
    it(`THM-008: ${name}`, () => {
      expect(contrast('#ffffff', primary)).toBeGreaterThanOrEqual(4.5)
      expect(contrast(text, mix(primary, page, 0.08))).toBeGreaterThanOrEqual(4.5)
      // A caution callout is tinted red by a background of its own (LANG-028).
      expect(contrast(text, hexChannels('#fef2f2'))).toBeGreaterThanOrEqual(4.5)
    })
  }
})
