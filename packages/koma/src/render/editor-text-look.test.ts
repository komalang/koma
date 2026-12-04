import { describe, expect, it } from 'vitest'
import { compileKomaStyle } from '../core/model/koma-style'
import { checkThemeCss } from '../core/model/themes/theme-css'

// Fictional looks for a harbour guide's highlighted words.
const compact = (css: string) => css.replace(/\s+/g, ' ')

describe('BOX-011 FP-024 THM-001: the words’ look on a slide reaches the editor laid over it', () => {
  it('mirrors a theme’s inline elements to the editor’s marks, with only the words’ look', () => {
    const { css, problems } = checkThemeCss(
      '.slide strong { color: #b03030; background: #ffe; padding: 2px }\n' +
        '.slide em { font-style: normal; text-decoration: underline }\n' +
        '.slide .koma-span[data-koma-classes~="tide"] { color: #205080; border: 1px solid }\n',
      'harbour',
    )
    expect(problems).toEqual([])
    const out = compact(css)
    expect(out).toContain(
      '[data-deck-theme="harbour"] .slide~.slide-layer .box-editor .cm-strong{color:#b03030}',
    )
    expect(out).toContain(
      '[data-deck-theme="harbour"] .slide~.slide-layer .box-editor .cm-em{font-style:normal;text-decoration:underline}',
    )
    expect(out).toContain(
      '[data-deck-theme="harbour"] .slide~.slide-layer .box-editor .koma-span[data-koma-classes~="tide"]{color:#205080}',
    )
    // The slide's own rules keep everything they had.
    expect(out).toContain('.slide strong{color:#b03030;background:#ffe;padding:2px}')
  })

  it('leaves a rule whose words depend on where they stand, or that has no words’ look', () => {
    const { css } = checkThemeCss(
      '.slide h2 strong { color: red }\n.slide strong { padding: 2px }\n.slide .box { color: red }\n',
      'harbour',
    )
    expect(css).not.toContain('box-editor')
  })

  it('mirrors a document’s or page’s classes and spans, and no other selector', () => {
    const { css, problems } = compileKomaStyle(
      '.tide { color: #205080; background-color: #eef; font-weight: 700 }\n' +
        'span.calm { color: #406040 }\nbox { color: #333 }\nbox.soft p { color: #444 }\n',
      'page-1',
    )
    expect(problems).toEqual([])
    const out = compact(css)
    expect(out).toMatch(
      /:where\(\.slide\[data-koma-css="page-1"\]\)~\.slide-layer \.box-editor [^{]*\[data-koma-classes~="tide"\][^{]*\{color:#205080;font-weight:700\}/,
    )
    expect(out).toMatch(/~\.slide-layer \.box-editor [^{]*calm[^{]*\{color:#406040\}/)
    expect(out.match(/box-editor/g)).toHaveLength(2)
  })
})
