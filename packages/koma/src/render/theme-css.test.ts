// @vitest-environment jsdom
import * as csstree from 'css-tree'
import { describe, expect, it } from 'vitest'
import { checkThemeCss } from '../core/model/themes/theme-css'
import { readThemeFolder } from '../core/model/themes/theme-folder'

const PREFIX = '[data-deck-theme="mine"]'

/** The selectors of every style rule in `css`, outside keyframes. */
const selectors = (css: string) =>
  [
    ...css
      .replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '')
      .matchAll(/(?:^|[{};])\s*([^@{};][^{};]*)\{/g),
  ]
    .flatMap(([, list = '']) => list.split(','))
    .map((selector) => selector.trim())

describe('checking a theme the deck did not come with', () => {
  it('THM-005: every selector stays inside the slides of a deck that uses the theme', () => {
    const { css, problems } = checkThemeCss(
      [
        '.slide { --koma-color: #123456 }',
        'h1 { color: blue }',
        '.note, .slide .quote { font-weight: 700 }',
        '@media (min-width: 10px) { p { margin: 0 } }',
        '@keyframes fade { from { opacity: 0 } to { opacity: 1 } }',
      ].join('\n'),
      'mine',
    )
    expect(problems).toEqual([])
    const found = selectors(css)
    expect(found.length).toBeGreaterThanOrEqual(5)
    // The slide's values also reach the layers laid over a slide.
    for (const selector of found) expect(selector).toMatch(/^\[data-deck-theme="mine"\] \.slide/)
    // A custom property keeps its value as written.
    expect(css).toMatch(/\[data-deck-theme="mine"\] \.slide\{--koma-color:\s*#123456\s*\}/)
    expect(css).toContain(`${PREFIX} .slide h1{color:blue}`)
    expect(css).toContain(`${PREFIX} .slide .quote`)
    expect(css).toContain('@keyframes fade{from{opacity:0}to{opacity:1}}')
  })

  it('THM-005: rules for the app itself are left out and reported', () => {
    const { css, problems } = checkThemeCss(
      'body { display: none } :root { --ui-accent: red } html .slide { color: red } .slide p { color: green }',
      'mine',
    )
    expect(css).not.toMatch(/body|:root|html|--ui-accent/)
    expect(css).toContain(`${PREFIX} .slide p{color:green}`)
    expect(problems).toHaveLength(3)
  })

  it('THM-005: resources come only from the theme folder, and fonts also from the web', () => {
    const { css, problems } = checkThemeCss(
      [
        '@import url("https://example.com/more.css");',
        '@import "other.css";',
        '.slide { background: url(images/paper.png) }',
        '.slide h1 { background: url(https://example.com/track.png) }',
        '.slide h2 { background: url(../../secret.png) }',
        '.slide h3 { background: url(/absolute.png) }',
        '.slide h4 { background: url("data:image/png;base64,AAAA") }',
        '@font-face { font-family: Mine; src: url(https://fonts.example.com/mine.woff2) }',
        '@font-face { font-family: Local; src: url(fonts/local.woff2) }',
        '@page { margin: 0 }',
        '.slide p { behavior: url(x.htc); -moz-binding: url(x.xml) }',
      ].join('\n'),
      'mine',
    )
    expect(css).not.toMatch(
      /@import|example\.com\/(more|track)|secret|absolute|@page|behavior|binding/,
    )
    expect(css).toContain('url(images/paper.png)')
    expect(css).toContain('data:image/png')
    expect(css).toContain('url(https://fonts.example.com/mine.woff2)')
    expect(css).toContain('url(fonts/local.woff2)')
    expect(problems).toHaveLength(8)
  })

  it('THM-005: a URL kept in a custom property is checked as any other', () => {
    const { css, problems } = checkThemeCss(
      '.slide { --koma-mark: url(https://example.com/track.png); --koma-paper: url(images/paper.png) }',
      'mine',
    )
    expect(css).not.toContain('example.com')
    expect(css).toContain('url(images/paper.png)')
    expect(problems).toEqual(['https://example.com/track.png is outside the theme folder'])
  })

  it('THM-005: strings an image function reads as URLs, and values that cannot be read, are checked too', () => {
    const { css, problems } = checkThemeCss(
      [
        '.slide h1 { background: image-set("https://example.com/a.png" 1x) }',
        '.slide h2 { background: image-set("images/b.png" 1x) }',
        '.slide { --odd: [url(https://example.com/c.png) }',
      ].join('\n'),
      'mine',
    )
    expect(css).not.toContain('example.com')
    expect(css).toContain('images/b.png')
    expect(problems).toContain('https://example.com/a.png is outside the theme folder')
    expect(
      problems.some(
        (problem) => problem.includes('example.com/c.png') || problem.includes('could not read'),
      ),
    ).toBe(true)
  })

  it('THM-005: escaped image functions cannot hide remote URLs in a variable fallback', () => {
    const { css, problems } = checkThemeCss(
      '.slide { background: i\\6d age-set(var(--missing, "https://example.invalid/a.png") 1x) }',
      'mine',
    )
    expect(css).not.toContain('example.invalid')
    expect(problems).toContain('https://example.invalid/a.png is outside the theme folder')
  })

  it('THM-005: a theme name that could break out of its selector is refused', () => {
    expect(() => checkThemeCss('.slide{}', 'x"] body, [a="')).toThrow()
  })
})

it('keeps the Web font policy while a local-only host rejects remote font loads', () => {
  const css = '@font-face{font-family:Remote;src:url(https://example.invalid/font.woff2)}'
  expect(checkThemeCss(css, 'local').css).toContain('https://example.invalid')
  const local = checkThemeCss(css, 'local', { localOnly: true })
  expect(local.css).not.toContain('https://')
  expect(local.problems).toContain('https://example.invalid/font.woff2 is outside the theme folder')
})

it.each([
  '.slide + .slide-layer .box-editor',
  '.sl\\69 de + .slide-layer .box-editor',
  '.slide\\2d layer ~ .sidebar',
  '.slide ~ .sidebar',
  '.slide.active + .slide-layer .box-editor',
  '.slide:is(.active, .current) ~ .sidebar',
  '.slide:has(.one + .two) + .slide-layer .box-editor',
  '.slide-layer + .sidebar',
  '.slide-tokens ~ .sidebar',
  '.slide || .sidebar',
])('THM-005: rejects a sibling or column escape out of the initial scope: %s', (selector) => {
  const checked = checkThemeCss(`${selector}{display:none}`, 'mine')
  expect(checked.css).toBe('')
  expect(checked.problems).toContainEqual(expect.stringContaining('not part of a slide'))
})

it('THM-005: a rejected selector does not remove valid sibling selectors in the same list', () => {
  const checked = checkThemeCss(
    '.slide + .slide-layer .box-editor, .slide .one + .two {color:red}',
    'mine',
  )
  expect(checked.css).not.toContain('.slide-layer')
  expect(checked.css).toContain(`${PREFIX} .slide .one+.two{color:red}`)
  expect(checked.problems).toHaveLength(1)
})

it('THM-005: internal siblings, attribute operators, quoted symbols and nested selector functions remain valid', () => {
  const source = [
    '.slide .one + .two',
    '.slide > .one ~ .two',
    '.slide[data-label="a + ~ b"] .note',
    '.slide[data-label~="a"] .note',
    '.slide :is(.one + .two, .note)',
    '.slide:has(> .one ~ .two) .note',
    '.slide:nth-child(2n + 1) .note',
    '.slide:not([data-label="+"]):where(:is(.active, .current)) > .one ~ .two',
  ]
    .map((selector) => `${selector}{color:red}`)
    .join('\n')
  const checked = checkThemeCss(source, 'mine')
  expect(checked.problems).toEqual([])
  let rules = 0
  csstree.walk(csstree.parse(checked.css), {
    visit: 'Rule',
    enter: () => {
      rules++
    },
  })
  expect(rules).toBe(8)
  expect(checked.css).toContain('.one+.two')
  expect(checked.css).toContain(':has(>.one~.two)')
  expect(checked.css).toContain('[data-label="a + ~ b"]')
})

it('THM-005: escaped punctuation in a class cannot impersonate a scope root', () => {
  const checked = checkThemeCss('.slide\\+other .sidebar{color:red}', 'mine')
  expect(checked.css).toContain(`${PREFIX} .slide .slide\\+other .sidebar`)
  expect(checked.problems).toEqual([])
})

it('THM-005: checked selectors match internal siblings but never the adjacent editor layer or sidebar', () => {
  document.body.innerHTML =
    '<div data-deck-theme="mine"><section class="slide"><p class="one"></p><p id="inside" class="two note"></p></section><div class="slide-layer"><div id="editor" class="box-editor"></div></div><aside id="sidebar" class="sidebar"></aside><div class="slide+other"><aside id="fake" class="sidebar"></aside></div></div>'
  const checked = checkThemeCss(
    '.slide + .slide-layer .box-editor, .slide ~ .sidebar, .slide .one + .two, .slide\\+other .sidebar {color:red}',
    'mine',
  )
  const matched = new Set<string>()
  csstree.walk(csstree.parse(checked.css), {
    visit: 'Rule',
    enter(rule) {
      if (rule.prelude.type !== 'SelectorList') throw Error('Unparsed rule')
      for (const node of document.querySelectorAll(csstree.generate(rule.prelude)))
        matched.add(node.id)
    },
  })
  expect([...matched]).toEqual(['inside'])
  document.body.replaceChildren()
})

it('THM-005: raw selectors and native nesting cannot bypass explicit selector scoping', () => {
  const checked = checkThemeCss('.slide { & + .slide-layer .box-editor { display:none } }', 'mine')
  expect(checked.css).not.toContain('box-editor')
  expect(checked.problems).not.toEqual([])
})

it('THM-005: theme.koma appearance uses the same scope boundary before being installed', () => {
  const theme = readThemeFolder('mine', {
    text: new Map([
      [
        'theme.koma',
        '===\ncss: |\n  title + .box-editor{display:none}\n  title{color:green}\n===\n+++\n---\nlayout: pair\n---\n[title x=5% y=5% w=90% h=10%: Sample]\n',
      ],
    ]),
    assets: new Map(),
  })
  if ('error' in theme) throw Error(theme.error)
  expect(theme.css).not.toContain('box-editor')
  // The rule that leaves the slide is left out alone, said at its line; the rest applies.
  expect(theme.css).toContain('{color:green}')
  expect(theme.problems).toContain(
    'theme.koma: line 3: CSS: Unsupported Koma selector: title+.box-editor',
  )
  expect(theme.komaLayouts).toHaveProperty('pair')
})

it.each([
  '.slide-layer .box-editor',
  '.slide-tokens',
  '.slide\\2d layer .box-editor',
  ':is(.slide-layer, .slide-tokens) .box-editor',
])('THM-005: external themes cannot target editor token mirrors: %s', (selector) => {
  const checked = checkThemeCss(`${selector}{display:none}`, 'mine')
  expect(checked.css).toBe('')
  expect(checked.problems).toContainEqual(expect.stringContaining('not part of a slide'))
})

it('THM-005: installed external CSS leaves the adjacent editor visible while slide content is styled', () => {
  document.body.innerHTML =
    '<main data-deck-theme="mine"><section class="slide"><p class="one"></p><p id="styled" class="two">Slide</p></section><div class="slide-layer"><div id="editor" class="box-editor">Editing</div></div><div class="slide-tokens" id="mirror">Tokens</div></main>'
  const checked = checkThemeCss(
    '.slide-layer .box-editor, .slide-tokens{display:none}.slide .one + .two{color:green}',
    'mine',
  )
  const style = document.createElement('style')
  style.textContent = checked.css
  document.head.append(style)
  try {
    expect(getComputedStyle(document.querySelector('#editor') as Element).display).not.toBe('none')
    expect(getComputedStyle(document.querySelector('#mirror') as Element).display).not.toBe('none')
    expect(getComputedStyle(document.querySelector('#styled') as Element).color).toBe(
      'rgb(0, 128, 0)',
    )
    expect(checked.problems).toHaveLength(2)
  } finally {
    style.remove()
    document.body.replaceChildren()
  }
})

it('THM-025: a slide qualified by what the editor layer also carries lends it its values; others not', () => {
  const { css, problems } = checkThemeCss(
    [
      '.slide[data-document-type="poster"] { --koma-font-size: 60px; color: red }',
      '.slide:lang(ja) { --only-slide-a: 1 }',
      '.slide.dark { --only-slide-b: 2 }',
    ].join('\n'),
    'mine',
  )
  expect(problems).toEqual([])
  expect(css).toContain(
    '[data-deck-theme="mine"] .slide-layer[data-document-type="poster"]:not([data-deck-theme]:not([data-deck-theme="mine"]) *){--koma-font-size:60px}',
  )
  expect(css.match(/--only-slide-a/g)).toHaveLength(1)
  expect(css.match(/--only-slide-b/g)).toHaveLength(1)
})

it('THM-025: the editor layers take the values of the nearest theme, in both theme forms', async () => {
  const { compileKomaStyle } = await import('../core/model/koma-style')
  document.body.innerHTML =
    '<main data-deck-theme="x"><div class="slide-layer" id="own"></div><span data-deck-theme="y"><div class="slide-tokens" id="other"></div></span></main>'
  const own = document.getElementById('own')
  const other = document.getElementById('other')
  const layersOf = (css: string) =>
    [...css.matchAll(/(?:^|})([^{}]*slide-(?:layer|tokens)[^{}]*)\{/g)].map((m) => m[1] ?? '')
  const sheets = [
    checkThemeCss('.slide { --koma-accent: red }', 'x').css,
    compileKomaStyle('page { --koma-accent: red }', 'x', 'theme').css,
  ]
  for (const css of sheets) {
    const selectors = layersOf(css)
    expect(selectors.length, css).toBeGreaterThan(0)
    expect(
      selectors.some((selector) => own?.matches(selector)),
      css,
    ).toBe(true)
    // Inside another theme's preview, that theme's values hold, whichever sheet comes later.
    expect(
      selectors.some((selector) => other?.matches(selector)),
      css,
    ).toBe(false)
  }
})
