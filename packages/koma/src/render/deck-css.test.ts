import { expect, it } from 'vitest'
import { thesisDeck } from '../../../../tests/fixtures/large-deck'
import { deckCssFiles, deckCssPath, deckCssText, readDeckCss } from '../core/lang/css/deck-css'
import { scanLines } from '../core/lang/parser/lines'
import { readText } from '../core/lang/text'
import { text } from '../core/lang/tree'
import { buildDeck } from '../core/model/deck'
import { readThemeFolder } from '../core/model/themes/theme-folder'
import { scopedStyleProblems, scopedStyles, sharedDocumentCss } from './styles/scoped-styles'

const codes = (source: string) => readText(source).findings.map((finding) => finding.code)

it('LANG-002: `css:` takes a literal block, a .css path, or a list of either, in written order', () => {
  const block = '===\ncss: |\n  title { color: red }\n===\n'
  expect(readDeckCss(block).pieces).toMatchObject([
    { kind: 'inline', css: 'title { color: red }\n' },
  ])
  expect(codes(block)).toEqual([])
  expect(text(readText(block).tree, 'css')).toBe('title { color: red }\n')
  for (const path of [
    'styles/deck.css',
    './styles/deck.css',
    '"styles/deck.css"',
    "'styles/deck.css'",
  ])
    expect(readDeckCss(`===\ncss: ${path}\n===\n`).pieces, path).toMatchObject([
      { kind: 'file', path: 'styles/deck.css' },
    ])
  const list = '===\ncss:\n  - a.css\n  - |\n    title { color: red }\n  - b/c.CSS\n===\n'
  expect(readDeckCss(list).pieces.map((piece) => piece.kind)).toEqual(['file', 'inline', 'file'])
  expect(deckCssFiles(list)).toEqual(['a.css', 'b/c.CSS'])
  expect(codes(list)).toEqual([])
  const files = new Map([
    ['a.css', '/* a */'],
    ['b/c.CSS', '/* c */'],
  ])
  expect(deckCssText(readDeckCss(list), files).css).toBe('/* a */\ntitle { color: red }\n\n/* c */')
})

it('LANG-002: any other value is said and applies nothing', () => {
  for (const value of [
    'title { color: red }',
    '>\n  title { color: red }',
    'https://example.invalid/a.css',
    '/abs/a.css',
    '../a.css',
    'a/../b.css',
    'a\\b.css',
    'a.txt',
    '12',
    '{a: b}',
    '\n  - title { color: red }',
    '[]',
  ]) {
    const source = `===\ncss: ${value}\n===\n[title: A]\n`
    // Not a form `css:` takes, or not YAML at all: either way it is said, and nothing is read.
    expect(readDeckCss(source).pieces, value).toEqual([])
    expect(
      codes(source).some((code) => code === 'bad-value' || code === 'bad-yaml'),
      value,
    ).toBe(true)
    expect(buildDeck(source, undefined).slides[0]?.css?.document ?? '', value).toBe('')
  }
  expect(deckCssPath('a/./b.css')).toBe('a/b.css')
  expect(deckCssPath('a//b.css')).toBeUndefined()
})

it('LANG-002: a page writes no CSS, and `:::` is reserved wherever it is written', () => {
  expect(codes('[title: A]\n+++\n---\ncss: |\n  title {}\n---\n[title: B]\n')).toContain(
    'setting-out-of-scope',
  )
  for (const source of [
    ':::\ntitle {}\n:::\n[title: A]\n',
    '[title: A]\n+++\n:::\ntitle {}\n:::\n',
  ])
    expect(codes(source)).toContain('misplaced-scoped-block')
})

it('LANG-002: a named sheet joins the deck CSS where it is written; one not read is an error', () => {
  const source = '===\ncss:\n  - |\n    title { color: red }\n  - deck.css\n===\n[title: A]\n'
  const read = buildDeck(source, undefined, {
    cssFiles: new Map([['deck.css', 'box { color: blue }']]),
  })
  expect(read.slides[0]?.css?.document).toBe('title { color: red }\n\nbox { color: blue }')
  expect(read.findings.map((f) => f.code)).not.toContain('css-file-unavailable')
  const missing = buildDeck(source, undefined, { cssFiles: new Map() })
  expect(missing.findings).toContainEqual(
    expect.objectContaining({ code: 'css-file-unavailable', line: 2, detail: 'deck.css' }),
  )
  expect(missing.slides[0]?.css?.document).toBe('title { color: red }\n')
  // A host that reads no files draws the written CSS and says nothing of the files.
  expect(buildDeck(source, undefined).findings.map((f) => f.code)).not.toContain(
    'css-file-unavailable',
  )
})

it('LANG-002 THM-002: a theme.koma names its style sheets with the same `css:`', () => {
  const source = '===\ntitle: Sheet\ncss:\n  - look.css\n  - |\n    title { color: red }\n===\n'
  const read = readThemeFolder('sheet', {
    text: new Map([
      ['theme.koma', source],
      ['look.css', 'page { color: #123456 }'],
    ]),
    assets: new Map(),
  })
  if ('error' in read) throw Error(read.error)
  expect(read.problems).toEqual([])
  expect(read.css).toContain('#123456')
  expect(read.css).toContain('red')
  const missing = readThemeFolder('sheet', {
    text: new Map([['theme.koma', source]]),
    assets: new Map(),
  })
  if ('error' in missing) throw Error(missing.error)
  expect(missing.problems.join(' ')).toContain('look.css')
  expect(missing.css).not.toContain('#123456')
})

it('LANG-002: an @import in the deck CSS, written or named, is said and not applied', () => {
  const cases: [string, Map<string, string> | undefined][] = [
    ['===\ncss: |\n  @import "other.css";\n  title { color: red }\n===\n[title: A]\n', undefined],
    [
      '===\ncss: a.css\n===\n[title: A]\n',
      new Map([['a.css', '@import url(https://example.invalid/b.css);']]),
    ],
  ]
  for (const [source, files] of cases) {
    const deck = buildDeck(source, undefined, files ? { cssFiles: files } : {})
    expect(scopedStyleProblems(deck).join(' ')).toContain('@import')
    expect(scopedStyles(deck.slides[0] as NonNullable<(typeof deck.slides)[0]>)).not.toContain(
      'example.invalid',
    )
  }
})

it("LANG-002, SRC-004: the deck's CSS read from the text before its first page is the one the whole text gives", () => {
  const css = '===\ntitle: x\ncss:\n  - a.css\n  - |\n    title { color: red }\n===\n'
  const decks = [
    css,
    `${css}\n+++\n\n[title: One]\n\n+++\n\n[title: Two]\n`,
    `\ufeff${css}+++\n[title: BOM]\n`,
    '\ufeff+++\n===\ncss: late.css\n===\n+++\n[title: After]\n',
    `${css.replaceAll('\n', '\r\n')}+++\r\n[title: CRLF]\r\n`,
    `${css.replaceAll('\n', '\r')}+++\r[title: CR]\r`,
    '```\n+++\n```\n===\ncss: fenced.css\n===\n+++\n',
    '"""\nnotes before\n===\ncss: a.css\n===\n+++\n[title: x]\n',
    '[box:\n===\ncss: a.css\n===\n+++\n]\n',
    '+++\n===\ncss: page.css\n===\n[title: no deck block]\n',
    '+++ name\n===\ncss: a.css\n===\n',
    'no settings at all\n',
    thesisDeck().source,
    thesisDeck({ lang: 'ja', paginate: true }).source.replace('===\n\n', 'css: d.css\n===\n\n'),
  ]
  for (const source of decks)
    expect(readDeckCss(source), JSON.stringify(source.slice(0, 80))).toEqual(
      readDeckCss(source, scanLines(source).lines),
    )
})

it('GH-004: a picture the deck CSS names while it is still arriving is never looked for beside the app', () => {
  const deck = buildDeck(
    '===\ncss: |\n  title { background: url(figs/bg.png) }\n===\n\n[title: Fictional]\n',
  )
  const slide = deck.slides[0] as NonNullable<(typeof deck.slides)[0]>
  const base = 'http://app.invalid/examples/welcome.koma'
  const arriving = Object.assign(new Map<string, string>(), {
    arriving: new Map([['figs/bg.png', { width: '40', height: '30' }]]),
  })
  const css = scopedStyles(slide, undefined, { images: arriving, base })
  expect(css).not.toContain('app.invalid')
  expect(css).toContain('koma=stand-in')
  // One that will not come, or could not be read, is missing: not fetched from the app either.
  const gone = Object.assign(new Map<string, string>(), {
    arriving: new Map([['figs/bg.png', null]]),
  })
  expect(scopedStyles(slide, undefined, { images: gone, base })).not.toContain('app.invalid')
  const unread = Object.assign(new Map<string, string>(), { unavailable: new Set(['figs/bg.png']) })
  expect(scopedStyles(slide, undefined, { images: unread, base })).not.toContain('app.invalid')
})

it('SRC-004: a page drawn again keeps its checked CSS only while its sources and pictures are the same', () => {
  const source =
    '===\ncss: |\n  title { background: url(figs/bg.png) }\n===\n\n[title: One]\n\n+++\n\n[title: Two]\n'
  const first = buildDeck(source)
  const page = first.slides[1] as NonNullable<(typeof first.slides)[1]>
  const arriving = Object.assign(new Map<string, string>(), {
    arriving: new Map([['figs/bg.png', { width: '40', height: '30' }]]),
  })
  const before = scopedStyles(page, undefined, { images: arriving })
  expect(before).toContain('koma=stand-in')
  // The same map, the picture in now: the page shows it.
  arriving.arriving.delete('figs/bg.png')
  arriving.set('figs/bg.png', 'blob:fictional-bg')
  expect(scopedStyles(page, undefined, { images: arriving })).toContain('blob:fictional-bg')
  // Writing on another page reuses this one, and draws it as before.
  const next = buildDeck(source.replace('[title: One]', '[title: One more]'), first)
  const kept = next.slides[1] as NonNullable<(typeof next.slides)[1]>
  expect(kept.content).toBe(page.content)
  expect(scopedStyles(kept, undefined, { images: arriving })).toBe(
    scopedStyles(page, undefined, { images: arriving }),
  )
  // The document's CSS changed: every page has it.
  const red = buildDeck(source.replace('url(figs/bg.png)', 'red'), next)
  expect(scopedStyles(red.slides[1] as (typeof red.slides)[1] & object, undefined, {})).toContain(
    'red',
  )
})

it('SRC-004: on a screen, the pages share one compiled copy of the document CSS', () => {
  const source = '===\ncss: |\n  title { color: red }\n===\n\n[title: One]\n\n+++\n\n[title: Two]\n'
  const deck = buildDeck(source)
  const [one, two] = deck.slides as [
    (typeof deck.slides)[0] & object,
    (typeof deck.slides)[1] & object,
  ]
  const shared = sharedDocumentCss(one)
  expect(shared).toBeDefined()
  expect(sharedDocumentCss(two)).toEqual(shared)
  expect(shared?.css).toContain(`[data-koma-doc-css="${shared?.id}"]`)
  expect(shared?.css).toContain('red')
  // The same rules, under the shared scope instead of each page's own.
  const own = scopedStyles(one)
  const id = own.match(/data-koma-styles="([^"]+)"/)?.[1] ?? ''
  expect(own).toBe(
    `<style data-koma-styles="${id}">${shared?.css.replaceAll(`data-koma-doc-css="${shared?.id}"`, `data-koma-css="${id}"`)}\n</style>`,
  )
  // A page drawn beside the shared sheet carries none of its own; an export carries it, as before.
  expect(scopedStyles(one, undefined, {}, true)).toBe('')
  expect(scopedStyles(two, undefined, {}, true)).toBe('')
  expect(scopedStyles(two)).toContain('red')
})

it('SRC-004: document CSS with keyframes stays in each page, where its names are made unique', () => {
  const deck = buildDeck(
    '===\ncss: |\n  @keyframes spin { to { opacity: 0 } }\n  title { animation: spin 1s }\n===\n\n[title: One]\n',
  )
  const slide = deck.slides[0] as (typeof deck.slides)[0] & object
  expect(sharedDocumentCss(slide)).toBeUndefined()
  expect(scopedStyles(slide, undefined, {}, true)).toBe(scopedStyles(slide))
})
