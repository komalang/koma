import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildDeck } from '../core/model/deck'
import { readBundledCss } from './read-css.test-util'
import { renderSlide } from './slide'

// THM-017: the deck's language picks the leading of titles and subtitles. Japanese sets them
// looser; any other language, or none written, sets them tighter. A theme, the deck's CSS or an
// element's own style still sets its own. The drawn values are checked in a browser
// (tests/e2e/title-leading.spec.ts); here, the model, the page markup and the rules.

const css = readBundledCss('packages/koma/src/render/slide.css')
const official = ['default', 'talk', 'report'].map((name) => [
  name,
  readFileSync(`packages/koma/src/core/themes/${name}/theme.koma`, 'utf8'),
])

/** The declarations of every rule whose selector is exactly `selector`, one after the next. */
const rule = (selector: string) =>
  css
    .split(`\n${selector} {`)
    .slice(1)
    .map((rest) => rest.slice(0, rest.indexOf('}')))
    .join('\n')

describe('THM-017: the deck language picks the title and subtitle leading', () => {
  it('THM-017: a page knows whether anyone wrote its language', () => {
    const deck = buildDeck(
      '===\ntitle: A\n===\n+++\n\n[title: A]\n\n+++\n---\nlang: en\n---\n[title: B]\n',
    )
    expect(deck.slides.map((s) => [s.lang, s.langDefault])).toEqual([
      ['ja', true],
      ['en', undefined],
    ])
    const written = buildDeck('===\nlang: ja\n===\n+++\n\n[title: A]\n')
    expect(written.slides[0]?.langDefault).toBeUndefined()
  })

  it('THM-017: the page markup marks a language no one wrote, and only that', () => {
    const [unwritten] = buildDeck('+++\n\n[title: A]\n').slides
    const [japanese] = buildDeck('===\nlang: ja\n===\n+++\n\n[title: A]\n').slides
    if (!unwritten || !japanese) throw new Error('Missing page')
    expect(renderSlide(unwritten)).toMatch(/<section [^>]*lang="ja" data-lang-default>/)
    expect(renderSlide(japanese)).toMatch(/<section [^>]*lang="ja">/)
    expect(renderSlide(japanese)).not.toContain('data-lang-default')
  })

  it('THM-017: unweighted defaults of 1.15 and 1.3, and 1.25 and 1.4 for a written Japanese', () => {
    expect(rule(':where(.slide)')).toMatch(/--koma-title-line-height: 1\.15;/)
    expect(rule(':where(.slide)')).toMatch(/--koma-subtitle-line-height: 1\.3;/)
    const japanese = rule(':where(.slide:lang(ja):not([data-lang-default]))')
    expect(japanese).toMatch(/--koma-title-line-height: 1\.25;/)
    expect(japanese).toMatch(/--koma-subtitle-line-height: 1\.4;/)
    expect(rule(':where(.slide .koma[data-tag="title"])')).toMatch(
      /line-height: var\(--koma-title-line-height\);/,
    )
    expect(rule(':where(.slide .koma[data-tag="subtitle"])')).toMatch(
      /line-height: var\(--koma-subtitle-line-height\);/,
    )
    // The cover's and section's title takes the same leading, only a larger size.
    expect(
      rule(
        ':where(.slide .koma:is([data-layout="cover"], [data-layout="section"])[data-tag="title"])',
      ),
    ).not.toMatch(/line-height/)
  })

  it.each(official)('THM-017: %s sets no fixed leading on a title or subtitle', (_name, source) => {
    const sheet = /css: \|\n([\s\S]*?)\n===/.exec(String(source))?.[1] ?? ''
    expect(sheet).not.toMatch(
      /(?:^|[\s,{])(?:title|subtitle)\b[^{]*\{[^}]*(?:^|[\s;{])line-height\s*:/m,
    )
  })
})
