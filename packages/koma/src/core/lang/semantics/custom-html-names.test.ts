import { expect, it } from 'vitest'
import { readTag } from '../parser/tag'
import { readText } from '../text'
import { text, walk } from '../tree'
import { isCustomKomaTagName, resolveKomaTags } from './koma-tags'

it('matches WHATWG custom-element naming rules, including reserved names and Unicode', () => {
  for (const name of ['a-b', 'math-α', 'emotion-😍', 'a-:x', 'a-]x', 'a-#x', 'a-.x', 'a-\\"x'])
    expect(isCustomKomaTagName(name), name).toBe(true)
  for (const name of [
    '',
    'theorem',
    'A-b',
    'a-B',
    'é-tag',
    'annotation-xml',
    'color-profile',
    'font-face',
    'font-face-src',
    'font-face-uri',
    'font-face-format',
    'font-face-name',
    'missing-glyph',
    'a- x',
    'a-\u0000x',
    'a-/x',
    'a->x',
  ])
    expect(isCustomKomaTagName(name), name).toBe(false)
})

it('LANG-020: page-number is reserved for the page number and never a theme tag', () => {
  expect(isCustomKomaTagName('page-number')).toBe(false)
  expect(resolveKomaTags({ 'page-number': { extends: 'box' } }).problems.length).toBeGreaterThan(0)
})

it('reads ordinary Unicode and quoted custom names without confusing syntax characters', () => {
  for (const [spelling, name] of [
    ['emotion-😍', 'emotion-😍'],
    ['"a-:x"', 'a-:x'],
    ['"a-]x"', 'a-]x'],
    ['"a-#x"', 'a-#x'],
    ['"a-.x"', 'a-.x'],
  ] as const) {
    const tag = readTag(`${spelling} #id .note: Body`, true)
    expect(tag, spelling).toMatchObject({ name, id: 'id', classes: ['note'], colon: true })
    const src = `[${spelling} #id .note: Body]\n`
    const read = readText(src, undefined, { [name]: { extends: 'box' } })
    expect(
      read.findings.filter((f) => f.level === 'error'),
      spelling,
    ).toEqual([])
    let found = false
    walk(read.tree, (node) => {
      if (text(node, 'name') === name) found = true
      return undefined
    })
    expect(found, spelling).toBe(true)
  }
})

it('rejects invalid custom names while retaining valid declarations', () => {
  const result = resolveKomaTags({
    theorem: { extends: 'box' },
    'my-theorem': { extends: 'box' },
    'font-face': { extends: 'box' },
  })
  expect(result.tags['my-theorem']).toBeDefined()
  expect(result.tags.theorem).toBeUndefined()
  expect(result.tags['font-face']).toBeUndefined()
  expect(result.problems).toHaveLength(2)
})

it('preserves quoted tag names through formatting, multiline input, CRLF and re-reading', async () => {
  const { applyChanges, formatKoma } = await import('../format')
  for (const name of [
    'a-:x',
    'a-]x',
    'a-[x',
    'a-#x',
    'a-.x',
    'a-"x',
    'a-\\x',
    'a-,x',
    'a-=x',
    'a-*x',
    'a-<x',
    'a-{x',
    'a-}x',
    'a-;x',
    'a-\u0001x',
    'a-\u007fx',
    'emotion-😍',
  ]) {
    for (const eol of ['\n', '\r\n']) {
      const spelling = JSON.stringify(name)
      const source = `[${spelling}:\n  Example\n]\n`.replaceAll('\n', eol)
      const out = applyChanges(source, formatKoma(source).changes)
      expect(formatKoma(out).changes, name).toEqual([])
      expect(out).toContain(spelling)
      const read = readText(out, undefined, { [name]: { extends: 'box' } })
      expect(
        read.findings.filter((finding) => finding.level === 'error'),
        name,
      ).toEqual([])
      let found = false
      walk(read.tree, (node) => {
        if (text(node, 'name') === name) found = true
        return undefined
      })
      expect(found, name).toBe(true)
    }
  }
})

it('LANG-007: a theme tag without a hyphen is reported, and a deck using it keeps its source', async () => {
  const { readKomaTheme } = await import('./pages/koma-theme')
  const { applyChanges, formatKoma } = await import('../format')
  const theme =
    '===\ntitle: Cards\ntags:\n  card: {extends: box}\n  my-card: {extends: box}\n  box: {extends: box}\n===\n'
  const read = readKomaTheme(theme)
  // The theme's text is never rewritten; only the hyphenated declaration is used.
  expect(read.komaTags).toEqual({ 'my-card': { extends: 'box' } })
  expect(read.problems).toEqual([
    'theme.koma: invalid tag name card: a theme tag is a custom element name: lowercase, with a hyphen, not reserved (my-card)',
    'theme.koma: tag box is built in and cannot be declared again',
  ])
  for (const eol of ['\n', '\r\n']) {
    const deck = '[card: Hello]\n[my-card: Fine]\n'.replaceAll('\n', eol)
    const drawn = readText(deck, undefined, read.komaTags)
    expect(drawn.findings.map((f) => [f.code, f.level, f.detail, f.line])).toEqual([
      ['unknown-tag', 'error', 'card', 1],
    ])
    // The undeclared name's content is drawn as a plain box; the declared tag keeps its name.
    const elements: [string | undefined, string | undefined, string][] = []
    walk(drawn.tree, (node) => {
      if (node.src?.kind === 'element')
        elements.push([text(node, 'name'), node.unknownTag, JSON.stringify(node)])
      return undefined
    })
    expect(elements.map(([name, unknown]) => [name, unknown])).toEqual([
      [undefined, 'card'],
      ['my-card', undefined],
    ])
    expect(elements[0]?.[2]).toContain('Hello')
    // Formatting leaves the written name as it is.
    expect(applyChanges(deck, formatKoma(deck).changes)).toBe(deck)
  }
})
