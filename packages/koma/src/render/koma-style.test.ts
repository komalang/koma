import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { readElementStyle } from '../core/lang/css/element-style'
import { readKomaTheme } from '../core/lang/semantics/pages/koma-theme'
import { compileKomaStyle } from '../core/model/koma-style'

it('LANG-026: rules inside @layout apply only on that layout, to any tag, and outweigh the same rule for every page', () => {
  const { css, problems } = compileKomaStyle(
    '@layout cover { subtitle { font-size: 46px } title { font-size: 90px } } subtitle { font-size: 40px }',
    'page-1',
  )
  expect(problems).toEqual([])
  // The layout's rules stand in its place; no @layout reaches the browser.
  expect(css).not.toContain('@layout')
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
    selector: selector ?? '',
    body: body ?? '',
  }))
  const weight = (selector: string) => selector.split(':is(.koma-specificity,*)').length - 1
  const cover = rules.filter((rule) => rule.selector.includes('[data-page-layout="cover"]'))
  // Every tag in the block is limited to the cover's pages, title as well as subtitle.
  expect(cover.map((rule) => rule.body)).toEqual(['font-size:46px', 'font-size:90px'])
  expect(cover[0]?.selector).toContain('[data-tag="subtitle"]')
  expect(cover[1]?.selector).toContain('[data-tag="title"]')
  const everyPage = rules.find((rule) => rule.body === 'font-size:40px')
  expect(everyPage?.selector).not.toContain('data-page-layout')
  // Written after it, the rule for every page still yields on the cover: one class-level step more.
  expect(weight(cover[0]?.selector ?? '')).toBe(weight(everyPage?.selector ?? '') + 1)
  // The same rules hold for a theme.
  expect(
    compileKomaStyle('@layout cover { subtitle { font-weight: 400 } }', 'plain', 'theme').problems,
  ).toEqual([])
})

it('LANG-026: @layout takes one layout name and a block of rules only', () => {
  for (const source of [
    '@layout { subtitle { color: red } }',
    '@layout cover content { subtitle { color: red } }',
    '@layout "cover" { subtitle { color: red } }',
    '@layout cover { color: red }',
    '@layout cover { @media print { title { color: red } } }',
    '@layout cover;',
  ])
    expect(compileKomaStyle(source, 'page-1').problems, source).not.toEqual([])
})

it('LANG-020: page-number selects the page number, alone and inside @layout', () => {
  const every = compileKomaStyle('page-number { color: red }', 'page-1')
  expect(every.problems).toEqual([])
  expect(every.css).toContain(':where(.slide[data-koma-css="page-1"]) :where(.page-counter)')
  const cover = compileKomaStyle('@layout cover { page-number { color: red } }', 'page-1')
  expect(cover.problems).toEqual([])
  expect(cover.css).toContain('[data-page-layout="cover"] :where(.page-counter)')
  // A theme writes it the same way.
  expect(compileKomaStyle('page-number { color: red }', 'plain', 'theme').problems).toEqual([])
})

it('LANG-020: the retired @page-number and @slide are ordinary unknown at-rules', () => {
  // Public release keeps no compatibility for retired forms (2026-11-17).
  for (const at of ['page-number', 'slide'])
    expect(compileKomaStyle(`@${at} { color: red }`, 'page-1').problems).toEqual([
      `@${at} is not supported by this compiler`,
    ])
  expect(compileKomaStyle('@slide.dark { color: red }', 'page-1').problems).toContain(
    '@slide is not supported by this compiler',
  )
})

it('compiles a list of source element selectors without exposing HTML internals', () => {
  const result = compileKomaStyle('theorem#result.important, .lead { color: red }', 'page-1')
  expect(result.problems).toEqual([])
  expect(result.css).toContain('data-tag="theorem"')
  expect(result.css).toContain('data-koma-id="result"')
  expect(result.css).toContain('data-koma-classes~="important"')
  expect(result.css).toContain('data-koma-classes~="lead"')
})

it('provides explicit scoped targets for the slide and generated page number', () => {
  const css = compileKomaStyle(
    'page {--ink: #333; background: white} page-number {color: var(--ink)} title {color: var(--ink)}',
    'page-1',
  )
  expect(css.problems).toEqual([])
  expect(css.css).toContain(':where(.slide[data-koma-css="page-1"])')
  expect(css.css).toContain(':where(.page-counter)')
  expect(css.css).toContain('data-tag="title"')
  expect(compileKomaStyle('page x {color:red}', 'page-1').problems.length).toBeGreaterThan(0)
})

it('checks theme resources while retaining Koma-only selector targets', () => {
  const css =
    '@font-face {font-family: Mine; src:url(fonts/mine.woff2)} theorem {background-image:url(images/a.svg)}'
  const result = compileKomaStyle(css, 'example', 'theme', {
    resolve: (path) => ({ 'fonts/mine.woff2': 'blob:font', 'images/a.svg': 'blob:image' })[path],
    localOnly: true,
  })
  expect(result.problems).toEqual([])
  expect(result.css).toContain('blob:font')
  expect(result.css).toContain('blob:image')
  expect(result.css).toContain('data-tag="theorem"')
  expect(
    compileKomaStyle('theorem {background:url(https://example.invalid/a)}', 'example', 'theme', {
      localOnly: true,
    }).problems,
  ).not.toEqual([])
})

it('rejects unsupported selectors, resources and rules as an atomic block', () => {
  for (const source of [
    'title, .lead > .x { color: red }',
    'title:hover { color: red }',
    'title { background: url(https://example.invalid/a) }',
    '@keyframes shared { from { opacity: 0 } to { opacity: 1 } }',
    'title { & .child { color: red } }',
  ]) {
    const result = compileKomaStyle(source, 'page-1')
    expect(result.css, source).toBe('')
    expect(result.problems.length, source).toBeGreaterThan(0)
  }
})

it('LANG-008, THM-023: a page rule’s padding is the room around its bands, drawn from --page-padding-*', () => {
  const { css, problems } = compileKomaStyle(
    'page { padding: 10% 5%; color: red } @layout content { page { padding-top: 30% !important } } title, page { padding: 4px }',
    'page-1',
  )
  expect(problems).toEqual([])
  // A `%` is of the page's height above and below, of its width at the sides; a written bottom is
  // the page number's margin, so the footer band keeps no more room (THM-024).
  expect(css).toContain(
    '--page-padding-top:calc(var(--page-height,1080px)*10/100);--page-padding-right:calc(var(--page-width,1920px)*5/100);--page-padding-bottom:calc(var(--page-height,1080px)*10/100);--page-padding-left:calc(var(--page-width,1920px)*5/100);--koma-footer-min:0px;color:red',
  )
  expect(css).toMatch(
    /\[data-page-layout="content"\][^{]*\{--page-padding-top:calc\(var\(--page-height,1080px\)\*30\/100\)!important\}/,
  )
  // An element's padding stays its own; the page's in the same rule becomes the page's padding.
  expect(css).toMatch(/"title"\]\)[^{]*\{padding:4px\}/)
  expect(css).toMatch(
    /\{--page-padding-top:4px;[^}]*--page-padding-left:4px;--koma-footer-min:0px\}/,
  )
  expect(css).not.toMatch(/[;{]padding:(?!4px)/)
})

it('THM-008: a list-style-type in theme or deck CSS also sets the marker the lists inside read', () => {
  for (const kind of ['slide', 'theme'] as const) {
    const { css, problems } = compileKomaStyle('main { list-style-type: "– " }', 'page-1', kind)
    expect(problems).toEqual([])
    expect(css).toContain('list-style-type:"– ";--koma-list-marker:"– "')
  }
  expect(readElementStyle("list-style-type: '✔ '").css).toContain('--koma-list-marker:"✔ "')
})

it('LANG-038: Markdown parts compile inside elements, alone, after a part and in @layout', () => {
  const { css, problems } = compileKomaStyle(
    'box.soft p { color: red } li { color: blue } p + p { margin-block-start: 1em } @layout cover { h3 { color: green } }',
    'page-1',
  )
  expect(problems).toEqual([])
  expect(css).toContain(
    ':where(.slide[data-koma-css="page-1"]) :where(.koma[data-tag][data-tag="box"]',
  )
  expect(css).toContain(':where(p:not(')
  expect(css).toContain('):is(koma-specificity,*)+:where(p:not(')
  expect(css).toContain('[data-page-layout="cover"] :where(:is(h3,h4,h5,h6).heading:not(')
  // A theme writes them the same way.
  expect(compileKomaStyle('p + ul { margin-block-start: 0 }', 'plain', 'theme').problems).toEqual(
    [],
  )
})

it('LANG-038: the page with a part is not applied, its rule left out alone', () => {
  for (const source of [
    'page p { color: red }',
    'page.dark li { color: red }',
    'page-number p { color: red }',
  ]) {
    // The reader says it (part-selector-unmatched); the rest of the sheet still applies.
    const compiled = compileKomaStyle(source, 'page-1')
    expect(compiled.problems, source).toEqual([])
    expect(compiled.css, source).toBe('')
  }
})

it('LANG-038: a Markdown name in a form that selects nothing leaves out its rule alone', () => {
  for (const source of [
    'ul { color: red }',
    'box > li { color: red }',
    'strong { color: red }',
    'box blockquote { color: red }',
    'p ~ p { color: red }',
    'box p li { color: red }',
    'p.x { color: red }',
    'box p:first-child { color: red }',
    'box strong { color: red }',
    '.lead > em { color: red }',
  ]) {
    const compiled = compileKomaStyle(`${source} box { color: blue }`, 'page-1')
    expect(compiled.problems, source).toEqual([])
    expect(compiled.css, source).toContain('color:blue')
    expect(compiled.css, source).not.toContain('color:red')
  }
})

it('LANG-038: a theme writes li { list-style-type: square } for every list item', () => {
  const { css, problems } = compileKomaStyle('li { list-style-type: square }', 'plain', 'theme')
  expect(problems).toEqual([])
  expect(css).toContain(':where(li:not(')
  expect(css).toContain('list-style-type:square')
})

it('LANG-038: a page with a part drops that rule alone, the rest of the sheet applying', () => {
  for (const rule of ['page p', 'page.dark li', ':is(ul)']) {
    const compiled = compileKomaStyle(`${rule} { color: red; }\nbox { color: blue; }`, 's')
    expect(compiled.problems, rule).toEqual([])
    expect(compiled.css, rule).toContain('color:blue')
    expect(compiled.css, rule).not.toContain('color:red')
  }
})

it('THM-023: the official grids and their fallback without round() compile with no problem', () => {
  for (const name of ['default', 'report', 'talk']) {
    const { css } = readKomaTheme(
      readFileSync(join(__dirname, `../core/themes/${name}/theme.koma`), 'utf8'),
    )
    const compiled = compileKomaStyle(css, 't', 'theme')
    expect(compiled.problems, name).toEqual([])
    expect(compiled.css, name).toMatch(/@supports not \(height: ?round\(down, ?1px, ?1px\)\)/)
  }
})

it('THM-025: a theme document’s page values reach the editor layers, as a folder theme’s do', () => {
  const { css, problems } = compileKomaStyle(
    'page { --koma-accent: red; color: blue; padding-top: 10% }\npage.dark { --only-a: 1 }\n@layout cover { page { --only-b: 2 } }',
    't',
    'theme',
  )
  expect(problems).toEqual([])
  const mirror =
    /\[data-deck-theme="t"\] :is\(\.slide-layer,\s*\.slide-tokens\)[^{]*\{([^}]*)\}/.exec(css)
  expect(mirror?.[1]).toBe('--koma-accent:red')
  expect(css.match(/--only-a/g)).toHaveLength(1)
  expect(css.match(/--only-b/g)).toHaveLength(1)
  // A deck's own CSS draws its pages only.
  expect(compileKomaStyle('page { --koma-accent: red }', 's').css).not.toContain('slide-layer')
})
