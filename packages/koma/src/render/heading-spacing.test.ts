import { describe, expect, it } from 'vitest'
import { buildKomaDeck } from '../core/model/deck-build'
import { OFFICIAL_THEMES } from '../core/model/themes/official-themes'
import { readBundledCss } from './read-css.test-util'
import { renderSlide } from './slide'

// LANG-017: local headings (h3–h6) are tight below and 1.35em above after a block; paragraphs
// and lists take the item gap, display blocks the block gap (LYT-017).

const css = readBundledCss('packages/koma/src/render/slide.css')

/** The declarations of every rule whose selector is exactly `selector`, one after the next. */
const rule = (selector: string) =>
  css
    .split(`\n${selector} {`)
    .slice(1)
    .map((rest) => rest.slice(0, rest.indexOf('}')))
    .join('\n')

describe('LANG-017: asymmetric vertical margins on local headings', () => {
  it('AGE-1418: sets the default bottom margin to 0.4em while keeping --koma-local-heading-gap', () => {
    const heading = rule('.slide :is(h3, h4, h5, h6).heading')
    expect(heading).toMatch(/margin: 0 0 var\(--koma-local-heading-gap, 0\.4em\);/)

    const inSlot = rule(
      '.slide [data-in-slot-editor]:has(.cm-line.md-koma-heading:last-child) > .cm-editor',
    )
    expect(inSlot).toMatch(/margin-bottom: var\(--koma-local-heading-gap, 0\.4em\);/)
    expect(css).not.toContain('--koma-local-heading-gap, 0.2em')
  })

  it('widens top margin to 1.35em immediately after a paragraph, list or display block', () => {
    const afterFlow = rule(
      '.slide\n  :is(p, ul, ol, dl, .math-display, pre, table, blockquote, .diagram, .figure, .grid)\n  + :is(h3, h4, h5, h6).heading',
    )
    expect(afterFlow).toMatch(/margin-top: 1\.35em;/)
  })

  it('renders local headings as adjacent siblings of p, ul, ol and dl', () => {
    const deck = buildKomaDeck(
      [
        '[main:',
        '  # First',
        '  Lead paragraph.',
        '',
        '  # After paragraph',
        '  - Bullet item',
        '',
        '  # After unordered list',
        '  1. Ordered item',
        '',
        '  # After ordered list',
        '  Term',
        '  : Definition',
        '',
        '  # After definition list',
        '  Closing text.',
        ']',
      ].join('\n'),
    )
    const slide = deck.slides[0]
    if (!slide) throw new Error('Missing slide')
    const html = renderSlide(slide)
    expect(html).toMatch(/<\/p>\s*<h3 class="heading heading-1"[^>]*>After paragraph<\/h3>/)
    expect(html).toMatch(/<\/ul>\s*<h3 class="heading heading-1"[^>]*>After unordered list<\/h3>/)
    expect(html).toMatch(/<\/ol>\s*<h3 class="heading heading-1"[^>]*>After ordered list<\/h3>/)
    expect(html).toMatch(/<\/dl>\s*<h3 class="heading heading-1"[^>]*>After definition list<\/h3>/)
  })

  it.each(Object.entries(OFFICIAL_THEMES))(
    'sets no conflicting heading margin or --koma-local-heading-gap override in %s',
    (_name, source) => {
      const sheet = /css: \|\n([\s\S]*?)\n===/.exec(source)?.[1] ?? ''
      expect(sheet).not.toContain('--koma-local-heading-gap')
      expect(sheet).not.toMatch(/(?:^|[\s,{])(?:h[3-6]|\.heading)\b[^{]*\{[^}]*margin/m)
    },
  )

  const scope =
    '.slide:not([data-document-type="article"], [data-document-type="poster"])\n  :not(li, figcaption, .koma-table-notes, .footnote, .grid, .figure, .koma-figure)\n  > '
  const DISPLAY = ':is(.math-display, pre, table, blockquote, .diagram, .figure, .grid)'
  /** The declarations of the one rule whose selector list contains `selector`. */
  const ruleWith = (selector: string) => {
    const at = css.indexOf(`${selector}`)
    if (at < 0) throw new Error(`Missing ${selector}`)
    return css.slice(css.indexOf('{', at), css.indexOf('}', at))
  }

  it('LYT-017: (1) heading + paragraph keeps the heading gap; (2) only p + p takes the item gap', () => {
    // Nothing but the heading's own gap sits between a heading and a paragraph: p has no top margin.
    expect(css).not.toMatch(/\.heading\s*\+\s*p\b/)
    expect(css).not.toMatch(/(?:^|[\s,(])p\s*\+\s*:is\(ul, ol, dl\)/m)
    // A paragraph before a paragraph or list gives the item gap, which closes up with fitting.
    expect(rule('.slide :not(li) > :is(p, ul, ol, dl):has(+ :is(p, ul, ol, dl))')).toContain(
      'var(--list-item-gap',
    )
    const gap = ruleWith(`${scope.replace(', .grid, .figure, .koma-figure', '')}:is(ul, ol, dl, `)
    expect(gap).toContain('var(--list-gap-share, 1)')
  })

  it('LYT-017: (3) display blocks are set apart by one symmetric block gap, on one side only', () => {
    // Above every display block that follows something: the block gap, or the items' where a
    // list meets it and that is larger.
    expect(rule(`${scope}*\n  + ${DISPLAY}`)).toMatch(/margin-top: var\(--block-gap\);/)
    expect(ruleWith(`${scope}:is(ul, ol, dl)\n  + ${DISPLAY},`)).toMatch(
      /margin-top: max\(var\(--list-item-gap\), var\(--block-gap\)\);/,
    )
    // Below: the block gap, given up when a display block, list or heading follows, so a flex
    // column never adds the two.
    for (const block of ['.slide .math-display', '.slide .diagram', '.slide pre']) {
      const text = css.slice(css.indexOf(`${block}`))
      expect(text.slice(0, text.indexOf('}'))).toMatch(/var\(--block-gap\)\)?;/)
    }
    expect(ruleWith(`${scope}:has(+ ${DISPLAY}),`)).toMatch(/margin-bottom: 0;/)
    expect(ruleWith(`${DISPLAY.slice(0, -1)}, .heading):has(`)).toMatch(/margin-bottom: 0;/)
    // A heading after a display block stands 1.35em off it, as after a paragraph.
    expect(
      rule(
        '.slide\n  :is(p, ul, ol, dl, .math-display, pre, table, blockquote, .diagram, .figure, .grid)\n  + :is(h3, h4, h5, h6).heading',
      ),
    ).toMatch(/margin-top: 1\.35em;/)
    // The block gap closes up with the item gap from its wide value towards 0.35em.
    const blockGap = rule('.slide,\n.slide :is(.koma, .slot, .box)')
    expect(blockGap).toContain('min(var(--koma-block-gap-min, 0.35em), var(--block-gap-wide))')
    expect(blockGap).toContain('var(--list-gap-share, 1)')
  })

  it('LANG-017 AGE-1418: display math right under a heading stands a little closer than the block gap', () => {
    expect(rule(`${scope}.heading\n  + .math-display`)).toMatch(
      /margin-top: var\(--heading-math-gap\);/,
    )
    // 0.5em, or the heading's own gap where larger, never wider than the block gap.
    expect(rule('.slide,\n.slide :is(.koma, .slot, .box)')).toContain(
      '--heading-math-gap: min(max(var(--koma-local-heading-gap, 0.4em), 0.5em), var(--block-gap));',
    )
    // A paragraph and display math stay set apart by the one symmetric block gap.
    expect(rule(`${scope}*\n  + ${DISPLAY}`)).toMatch(/margin-top: var\(--block-gap\);/)
    expect(css).not.toMatch(/\bp\s*\+\s*\.math-display/)
    expect(css).not.toMatch(/\.math-display\s*\+\s*p\b/)
  })

  it('LYT-017 AGE-1418: the slide block gap follows the box text size, 28px in the 40px body', () => {
    const SLIDE = '.slide:not([data-document-type="article"], [data-document-type="poster"])'
    const wide = rule(`${SLIDE},\n${SLIDE} :is(.koma, .slot, .box)`)
    // 0.7em of the box's text, capped by the theme's value and held up by an explicit minimum.
    expect(wide).toContain(
      '--block-gap-wide: min(var(--koma-block-gap), max(0.7em, var(--koma-block-gap-min, 0px)));',
    )
    const tokens = rule('.slide,\n.slide-layer,\n.slide-tokens')
    const body = Number(/--koma-font-size: (\d+)px;/.exec(tokens)?.[1])
    const block = Number(/--koma-block-gap: (\d+)px;/.exec(tokens)?.[1])
    expect(block / body).toBeCloseTo(0.7, 5)
    // Both ends are registered lengths, so their em is the box's, not a code block's or a table's.
    for (const name of ['--block-gap-wide', '--block-gap-tight'])
      expect(rule(`@property ${name}`)).toMatch(/syntax: "<length>";\s*inherits: true;/)
    // A document or a poster keeps its kind's fixed value; a grid keeps the theme's gap.
    expect(rule('.slide,\n.slide :is(.koma, .slot, .box)')).toContain(
      '--block-gap-wide: var(--koma-block-gap);',
    )
    expect(rule('.slide .grid:not(:where(.koma[data-tag="table"]))')).toContain(
      'gap: var(--koma-block-gap) var(--koma-column-gap, var(--koma-block-gap));',
    )
  })

  it('LANG-017 LYT-017: a list under a heading takes the item gap, on the list alone', () => {
    expect(rule(`${scope}.heading\n  + :is(ul, ol, dl)`)).toMatch(
      /margin-top: max\(var\(--koma-local-heading-gap, 0\.4em\), var\(--list-item-gap\)\);/,
    )
    expect(css).not.toContain('var(--list-item-gap) * 1.5')
  })

  it('LYT-017: (5) first children, grid and figure parts, and list items add no gap above', () => {
    // Every new top margin needs a block before it, inside a scope that leaves out items,
    // captions, table notes, footnotes, and what a grid or figure holds.
    const tops = css.match(/[^{}]*\{[^}]*margin-top: (?:var\(--block-gap\)|max\()[^}]*/g) ?? []
    expect(tops.length).toBeGreaterThanOrEqual(3)
    for (const top of tops) {
      expect(top).toMatch(
        /:not\(li, figcaption, \.koma-table-notes, \.footnote, \.grid, \.figure, \.koma-figure\)/,
      )
      expect(top).toMatch(/\+ /)
    }
    expect(rule('.slide .grid:not(:where(.koma[data-tag="table"])) > *')).toMatch(/margin: 0;/)
    expect(rule('.slide li > :is(p, ul, ol)')).toMatch(/margin: 0;/)
  })
})

describe('PAGE-004 LANG-017: documents and posters keep fixed spacing, tightest to widest', () => {
  const KINDS =
    '.slide:is([data-document-type="article"], [data-document-type="poster"]),\n.slide-layer:is([data-document-type="article"], [data-document-type="poster"])'
  const em = (name: string) => {
    const value = new RegExp(`${name}: ([\\d.]+)em;`).exec(rule(KINDS))?.[1]
    if (!value) throw new Error(`Missing ${name}`)
    return Number(value)
  }
  const px = (kind: string, name: string) =>
    Number(
      new RegExp(`${name}: ([\\d.]+)px;`).exec(
        rule(`.slide[data-document-type="${kind}"],\n.slide-layer[data-document-type="${kind}"]`),
      )?.[1],
    )

  it.each(['article', 'poster'])('orders the %s gaps by how closely the blocks belong', (kind) => {
    const heading = em('--koma-local-heading-gap')
    const item = em('--koma-item-gap')
    const paragraph = em('--koma-paragraph-gap')
    const block = px(kind, '--koma-block-gap') / px(kind, '--koma-font-size')
    const above = Number(
      /margin-top: ([\d.]+)em;/.exec(
        rule(
          '.slide\n  :is(p, ul, ol, dl, .math-display, pre, table, blockquote, .diagram, .figure, .grid)\n  + :is(h3, h4, h5, h6).heading',
        ),
      )?.[1],
    )
    // A heading binds to what follows it no less tightly than a nested item to the one before.
    expect(heading).toBeLessThanOrEqual(item / 2)
    expect(item / 2).toBeLessThan(item)
    expect(item).toBeLessThan(paragraph)
    expect(paragraph).toBeLessThan(block)
    expect(Math.max(block, paragraph, heading)).toBeLessThan(above)
  })

  it('leaves documents and posters out of the slide rules that fitting closes up', () => {
    expect(css).not.toContain('.slide:not([data-document-type="article"])\n')
    const fitted = css.match(/[^{}]*\{[^}]*(?:--list-item-gap|--block-gap)[^}]*\}/g) ?? []
    for (const block of fitted.filter((text) => /margin-top: max\(/.test(text)))
      expect(block).toContain(':not([data-document-type="article"], [data-document-type="poster"])')
  })

  it('lets the block before a heading give up its margin, and a heading before a display block take the block gap', () => {
    const scope =
      '.slide:is([data-document-type="article"], [data-document-type="poster"])\n  :not(li, figcaption, .koma-table-notes, .footnote, .grid, .figure, .koma-figure)\n  > '
    expect(
      rule(
        `${scope}:is(p, ul, ol, dl, .math-display, pre, table, blockquote, .diagram, .figure, .grid):has(\n    + .heading\n  )`,
      ),
    ).toMatch(/margin-bottom: 0;/)
    expect(
      rule(
        `${scope}.heading:has(+ :is(.math-display, pre, table, blockquote, .diagram, .figure, .grid))`,
      ),
    ).toMatch(/margin-bottom: var\(--block-gap\);/)
  })
})
