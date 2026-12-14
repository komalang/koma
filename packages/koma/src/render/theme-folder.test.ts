// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { buildDeck } from '../core/model/deck'
import { readThemeFolder } from '../core/model/themes/theme-folder'
import { renderSlide } from './slide'

const files = (text: Record<string, string>, assets: Record<string, string> = {}) => ({
  text: new Map(Object.entries(text)),
  assets: new Map(Object.entries(assets)),
})

describe('reading a theme folder', () => {
  it('THM-002: a theme is theme.css with its fonts and images, and a description', () => {
    const theme = readThemeFolder(
      'my-theme',
      files(
        {
          'theme.css':
            '.slide { --koma-background: url(images/paper.png) } @font-face { font-family: Mine; src: url(fonts/mine.woff2) }',
          'theme.json': JSON.stringify({
            name: 'My theme',
            version: '1.2.0',
            license: 'CC-BY-4.0',
            kinds: ['slide', 'article'],
          }),
        },
        { 'images/paper.png': 'blob:local/paper', 'fonts/mine.woff2': 'blob:local/mine' },
      ),
    )
    if ('error' in theme) throw new Error(theme.error)
    expect(theme).toMatchObject({
      name: 'My theme',
      version: '1.2.0',
      license: 'CC-BY-4.0',
      kinds: ['slide', 'article'],
      problems: [],
    })
    // Scoped to the decks that use it, with its files as local URLs.
    expect(theme.css).toContain('[data-deck-theme="my-theme"] .slide')
    expect(theme.css).toContain('url(blob:local/paper)')
    expect(theme.css).toContain('url(blob:local/mine)')
  })

  it('THM-002: a folder without theme.css is not a theme', () => {
    const theme = readThemeFolder('t', files({ 'theme.json': '{"name":"x"}' }))
    expect(theme).toEqual({ error: 'theme.css is missing' })
  })

  it('THM-002: what a theme may not hold, or does not describe, is reported', () => {
    const theme = readThemeFolder(
      'loose',
      files(
        {
          'theme.css': '.slide h1 { background: url(images/missing.png) } .slide p { color: red }',
        },
        { 'app.js': 'blob:local/js', 'page.html': 'blob:local/html' },
      ),
    )
    if ('error' in theme) throw new Error(theme.error)
    // Without a description, the folder's name stands in and slides are assumed.
    expect(theme.name).toBe('loose')
    expect(theme.kinds).toEqual(['slide'])
    expect(theme.css).not.toContain('missing.png')
    expect(theme.css).toContain('color:red')
    expect(theme.problems).toEqual([
      'theme.json is missing; a theme describes its name, version, license and kinds',
      'app.js is a script or a page, which a theme may not hold',
      'page.html is a script or a page, which a theme may not hold',
      'images/missing.png is outside the theme folder',
    ])
  })

  it('THM-002: a description that cannot be read is reported, and its readable parts kept', () => {
    const broken = readThemeFolder('b', files({ 'theme.css': '', 'theme.json': '{name' }))
    if ('error' in broken) throw new Error(broken.error)
    expect(broken.problems[0]).toMatch(/^theme\.json cannot be read/)
    const odd = readThemeFolder(
      'o',
      files({ 'theme.css': '', 'theme.json': '{"name":"O","kinds":["slide","wall"]}' }),
    )
    if ('error' in odd) throw new Error(odd.error)
    expect(odd.kinds).toEqual(['slide'])
    expect(odd.problems).toEqual(['"wall" is not a kind of page'])
  })

  it.each([
    ['templates.md', 'legacy slide templates'],
    ['masters.md', 'legacy theme masters'],
  ])(
    'THM-004, MST-012: retired %s is diagnosed without changing theme resources or source',
    (path, kind) => {
      const source = files(
        {
          'theme.css':
            '.slide { --koma-background: url(images/paper.png) } @font-face { font-family: Mine; src: url(fonts/mine.woff2) }',
          'theme.json': JSON.stringify({
            name: 'T',
            boxStyles: { note: 'Note' },
          }),
        },
        { 'images/paper.png': 'blob:paper', 'fonts/mine.woff2': 'blob:font' },
      )
      const before = readThemeFolder('t', source)
      if ('error' in before) throw new Error(before.error)
      for (const retired of [
        '',
        '# Old\r\n---master: base\r\n:::slot {name=title}\r\n',
        '[title: Not a substitute canonical template]',
      ]) {
        const text = new Map(source.text)
        text.set(path, retired)
        const after = readThemeFolder('t', { ...source, text })
        if ('error' in after) throw new Error(after.error)
        expect(after).not.toHaveProperty('templates')
        expect(after.problems).toEqual([
          `${path}: ${kind} are no longer supported`,
          ...before.problems,
        ])
        expect({ ...after, problems: [] }).toEqual({ ...before, problems: [] })
        expect(text.get(path)).toBe(retired)
        expect([...source.assets]).toEqual([
          ['images/paper.png', 'blob:paper'],
          ['fonts/mine.woff2', 'blob:font'],
        ])
      }
      expect(before.css).toContain('blob:paper')
      expect(before.css).toContain('blob:font')
    },
  )

  it.each([
    ['theme.css', { 'theme.css': '.slide { color: #123456 }', 'theme.json': '{"name":"L"}' }],
    ['theme.koma', { 'theme.koma': '===\ntitle: L\ncss: |\n  page { color: #123456 }\n===\n' }],
  ])('THM-002: nothing in the %s theme’s layouts/ folder is read or reported', (_, own) => {
    const without = readThemeFolder('l', files(own))
    const layouts = {
      'layouts/pair.html': '<div data-slot="title"></div><script>x()</script>',
      'layouts/content.html': '<footer>{{footer}}</footer><div data-slot="body"></div>',
      'layouts/run.js': 'x()',
      'layouts/notes.css': 'page { color: red }',
    }
    const theme = readThemeFolder(
      'l',
      files(
        { ...own, ...layouts },
        { 'layouts/band.svg': 'blob:band', 'images/paper.png': 'blob:paper' },
      ),
    )
    if ('error' in theme || 'error' in without) throw new Error('not a theme')
    expect(theme).toEqual(without)
    expect(theme).not.toHaveProperty('layouts')
    expect(theme.problems.join(' ')).not.toContain('layouts/')
  })

  it('THM-002: a style sheet theme.koma names in its layouts/ folder is unavailable, not applied', () => {
    const theme = readThemeFolder(
      'l',
      files({
        'theme.koma': '===\ntitle: L\ncss: layouts/notes.css\n===\n',
        'layouts/notes.css': 'page { color: #654321 }',
      }),
    )
    if ('error' in theme) throw new Error(theme.error)
    expect(theme.css).not.toContain('654321')
    expect(theme.problems.join(' ')).toContain('layouts/notes.css')
  })

  it('THM-002: a theme’s CSS cannot reach a picture in its layouts/ folder', () => {
    const theme = readThemeFolder(
      'l',
      files(
        {
          'theme.css': '.slide { --a: url(layouts/band.svg); --b: url(images/paper.png) }',
          'theme.json': '{"name":"L"}',
        },
        { 'layouts/band.svg': 'blob:band', 'images/paper.png': 'blob:paper' },
      ),
    )
    if ('error' in theme) throw new Error(theme.error)
    expect(theme.css).not.toContain('blob:band')
    expect(theme.css).toContain('blob:paper')
  })

  it('THM-008: theme.json declares box styles by class and name; anything else is reported', () => {
    const theme = readThemeFolder(
      's',
      files({
        'theme.css': '',
        'theme.json': JSON.stringify({
          name: 'S',
          boxStyles: { quote: 'Quote', result: 'Result', 'Bad Name': 'X', empty: '' },
        }),
      }),
    )
    if ('error' in theme) throw new Error(theme.error)
    expect(theme.boxStyles.map(({ name, label }) => ({ name, label }))).toEqual([
      { name: 'quote', label: 'Quote' },
      { name: 'result', label: 'Result' },
    ])
    expect(theme.problems).toEqual([
      'boxStyles: "Bad Name" is not a class name',
      'boxStyles: "empty" has no name to show',
    ])
  })
})

it.each([
  '{"name":"First","name":"Second","layouts":[]}',
  '{"name":"Ambiguous","layouts":[],"layouts":[]}',
  '{"layouts":[{"name":"pair","name":"other","slots":[]}]}',
  '{"layouts":[{"name":"pair","slots":[],"slots":[]}]}',
  '{"layouts":[{"name":"pair","slots":[{"name":"title","x":5,"x":20,"y":5,"w":90,"h":10}]}]}',
  '{"boxStyles":{"note":"First","note":"Second"},"layouts":[]}',
  String.raw`{"layouts":[],"lay\u006futs":[]}`,
])(
  'THM-002: duplicate JSON object fields cannot silently choose appearance or layout values: %s',
  (json) => {
    const source = files(
      {
        'theme.css': '.slide { color: #123456 }',
        'theme.json': json,
      },
      { 'picture.svg': 'blob:picture' },
    )
    const before = { text: [...source.text], assets: [...source.assets] }
    const theme = readThemeFolder('declared', source)
    if ('error' in theme) throw Error(theme.error)
    expect(theme.komaLayouts).toEqual({})
    expect(theme.name).toBe('declared')
    expect(theme.boxStyles).toEqual([])
    expect(
      theme.problems.filter((problem) => problem.startsWith('theme.json: duplicate object field')),
    ).toHaveLength(1)
    expect(theme.problems).toContainEqual(
      expect.stringMatching(
        /^theme\.json: duplicate object field at UTF-16 offset \d+; description is not applied$/,
      ),
    )
    expect(theme.css).toContain('#123456')
    expect({ text: [...source.text], assets: [...source.assets] }).toEqual(before)
  },
)

it('THM-002: valid JSON strings resembling duplicate keys remain data and strict JSON admission stays unchanged', () => {
  const source = files({
    'theme.css': '',
    'theme.json': JSON.stringify({
      name: 'Quotes: "x": 1, "x": 2 / 😀',
      version: '2',
      layouts: [{ name: 'pair', slots: [{ name: 'title', x: 5, y: 5, w: 90, h: 10 }] }],
    }),
  })
  const theme = readThemeFolder('declared', source)
  if ('error' in theme) throw Error(theme.error)
  expect(theme.name).toBe('Quotes: "x": 1, "x": 2 / 😀')
  expect(theme.komaLayouts).toEqual({})
  expect(theme.problems).toContain(
    'theme.json: layouts are not applied; define layouts in theme.koma',
  )
  const yamlOnly = readThemeFolder(
    'declared',
    files({ 'theme.css': '', 'theme.json': '{name: YAML}' }),
  )
  if ('error' in yamlOnly) throw Error(yamlOnly.error)
  expect(yamlOnly.problems[0]).toMatch(/^theme\.json cannot be read:/)
})

describe('theme.koma as the theme source', () => {
  const header =
    '===\ntitle: Authored\ntags: {lab-one: {extends: box}, lab-項目: {extends: box}}\n===\n'
  // A layout page whose positioned samples define its frames (THM-011).
  const page = (name: string, body = '[title x=5% y=5% w=90% h=10%: Sample words]') =>
    `+++\n---\nlayout: ${name}\n---\n${body}\n`
  const read = (
    source: string,
    extra: Record<string, string> = {},
    assets: Record<string, string> = {},
  ) => {
    const input = files({ 'theme.koma': source, ...extra }, assets)
    const before = { text: [...input.text], assets: [...input.assets] }
    const theme = readThemeFolder('authored', input)
    if ('error' in theme) throw Error(theme.error)
    expect({ text: [...input.text], assets: [...input.assets] }).toEqual(before)
    return theme
  }

  it('THM-011: reads declared tags, sample frames and resources independently of sample text', () => {
    const source =
      header.replace(/===\n$/, '') +
      'css: |\n  page { color: #123456; background: url(figs/paper.svg) }\n  @font-face {font-family: Mine; src: url(fonts/mine.woff2)}\n===\n' +
      page(
        'pair',
        '[title x=5% y=5% w=90% h=10%: Sample words]\n[lab-one #sample .tint x=-5% y=25% w=110% h=60%: Private sample]',
      ) +
      page('facts', '[lab-項目 x=96px y=216px w=768px h=540px: 見本]')
    const theme = read(
      source,
      {},
      { 'figs/paper.svg': 'blob:paper', 'fonts/mine.woff2': 'blob:font' },
    )
    expect(theme.problems).toEqual([])
    expect(theme.komaTags).toEqual({
      'lab-one': { extends: 'box' },
      'lab-項目': { extends: 'box' },
    })
    expect(theme.komaLayouts).toEqual({
      pair: { title: [5, 5, 90, 10], 'lab-one': [-5, 25, 110, 60] },
      facts: { 'lab-項目': [5, 20, 40, 50] },
    })
    expect(theme.css).toContain('blob:paper')
    expect(theme.css).toContain('blob:font')
    expect(JSON.stringify(theme.komaLayouts)).not.toMatch(/Private sample|sample|note|見本/)
  })

  it('THM-011: an unknown sample defines neither a tag nor a frame; an unplaced one defines none', () => {
    const theme = read(
      header +
        page(
          'pair',
          '[lab-one x=5% y=5% w=40% h=30%: Example]\n[other x=10% y=20% w=30% h=40%: Example]',
        ),
    )
    expect(theme.komaLayouts).toEqual({ pair: { 'lab-one': [5, 5, 40, 30] } })
    expect(theme.komaTags).not.toHaveProperty('other')
    const missing = read(`${header}+++\n---\nlayout: missing\n---\n[lab-one: Example]\n`)
    expect(missing.komaLayouts).toEqual({})
    expect(missing.problems.join(' ')).toContain('needs a sample element with a position and size')
  })

  it('does not copy example text, classes, IDs, nested or fenced content into a document', () => {
    const theme = read(
      header +
        page(
          'pair',
          '[title x=5% y=5% w=90% h=10%: Sample words]\n[lab-one #sample .tint x=5% y=25% w=40% h=60%: Private sample]',
        ),
    )
    const source = '+++\n---\nlayout: pair\n---\n[title: User title]\n[lab-one: User evidence]\n'
    const deck = buildDeck(source, undefined, {
      komaLayouts: theme.komaLayouts,
      komaTags: theme.komaTags,
    })
    const slide = deck.slides[0]
    if (!slide) throw Error('No user slide')
    const html = renderSlide(slide)
    expect(html).toContain('User title')
    expect(html).toContain('User evidence')
    expect(html).not.toMatch(/Private sample|id="sample"|note/)
    expect(slide.content.text).toBe(source.slice(source.indexOf('[title: User title]')))
  })

  it.each([
    'x=5% y=5% w=90%',
    'x=5 y=5% w=90% h=10%',
    'x=5mm y=5% w=90% h=10%',
    'x=5% x=20% y=5% w=90% h=10%',
    'x=5% y=5% w=0% h=10%',
    'x=5% y=5% w=90% h=-10%',
  ])('THM-011: rejects an invalid sample frame atomically: %s', (frame) => {
    const theme = read(header + page('broken', `[title ${frame}: Sample]`) + page('valid'))
    expect(Object.keys(theme.komaLayouts)).toEqual(['valid'])
    expect(theme.problems.some((problem) => problem.startsWith('theme.koma:'))).toBe(true)
  })

  it.each(['box', 'col', 'row', 'notes', 'bad name', 'x"><script>'])(
    'rejects reserved or invalid layout names %s',
    (name) => {
      const theme = read(header + page(JSON.stringify(name)) + page('valid'))
      expect(Object.keys(theme.komaLayouts)).toEqual(['valid'])
      expect(theme.problems.join(' ')).toContain('layout name')
    },
  )

  it('diagnoses duplicate layouts and missing page-local settings without modifying the source', () => {
    const theme = read(header + page('pair') + page('pair') + page('valid'))
    expect(Object.keys(theme.komaLayouts)).toEqual(['valid'])
    expect(theme.problems.join(' ')).toContain('duplicate layout')
    const inherited = read(`===\nlayout: inherited\n===\n+++\n\n[title: Example]\n${page('valid')}`)
    expect(Object.keys(inherited.komaLayouts)).toEqual(['valid'])
    expect(inherited.problems.join(' ')).toContain('page needs its own layout setting')
  })

  it('keeps explicit theme.koma authoritative and diagnoses unsupported inheritance and page CSS', () => {
    const source =
      header.replace('title: Authored', 'title: Authored\ntheme: paper').replace(/===\n$/, '') +
      'css: |\n  page {color: #123456}\n===\n' +
      page('pair').replace('---\n[title', '---\n:::\npage {color: blue}\n:::\n[title')
    const theme = read(source, {
      'theme.css': 'page {color:red}',
      'theme.json': '{}',
      'layouts/old.html': '<div></div>',
    })
    expect(theme.name).toBe('Authored')
    expect(theme.css).toContain('#123456')
    expect(theme.css).not.toContain('blue')
    expect(theme.problems.join(' ')).toContain('theme inheritance is not supported')
    expect(theme.problems.join(' ')).toContain('misplaced-scoped-block')
    expect(theme.problems.join(' ')).toContain('not applied because theme.koma is the theme source')
    expect(theme.problems.join(' ')).not.toContain('layouts/old.html')
  })

  it('enforces resource checks and diagnoses structural errors', () => {
    const input = files(
      {
        'theme.koma':
          header.replace(/===\n$/, '') +
          'css: |\n  @font-face {font-family: Remote;src:url(https://example.invalid/font.woff2)}\n===\n' +
          page('pair'),
      },
      { 'code.js': 'blob:code', 'page.html': 'blob:page' },
    )
    const theme = readThemeFolder('authored', { ...input, localOnly: true })
    if ('error' in theme) throw Error(theme.error)
    expect(theme.css).not.toContain('https:')
    expect(theme.problems.join(' ')).toContain('outside the theme folder')
    expect(theme.problems.join(' ')).toContain('script or a page')
    const broken = read(`${header}:::\npage {color:red}\n${page('valid')}`)
    expect(broken.css).toBe('')
    expect(broken.problems.join(' ')).toContain('misplaced-scoped-block')
  })
})
