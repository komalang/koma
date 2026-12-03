import { describe, expect, it } from 'vitest'
import { shippedThemeSource } from '../core/model/themes/official-themes'
import { standardForm } from './commands/common'
import { unreadThemeLayouts } from './commands/findings'
import { type Env, run } from './koma'

/** A deck folder held in memory; lint reads only through `read` and `exists` (no browser). */
function folder(files: Record<string, string>) {
  const disk = new Map(Object.entries(files).map(([k, v]) => [k, new TextEncoder().encode(v)]))
  const out: string[] = []
  const e: Env = {
    read: (path) => {
      const bytes = disk.get(path)
      if (!bytes) throw Object.assign(new Error(`no such file: ${path}`), { code: 'ENOENT' })
      return bytes
    },
    // A folder exists when a file is in it.
    exists: (path) => disk.has(path) || [...disk.keys()].some((key) => key.startsWith(`${path}/`)),
    write: () => {
      throw new Error('lint writes nothing')
    },
    stdout: (text) => void out.push(text),
    stderr: () => {},
    makeFolder: () => {},
  }
  return {
    e,
    findings: () =>
      JSON.parse(out.join('')).findings as { code: string; level: string; detail?: string }[],
  }
}

const plain = shippedThemeSource('default') ?? ''
/** A fictional deck-folder theme: default, with its contents layout renamed to one only it has. */
const theme = plain
  .replace('layout: outline', 'layout: agenda')
  .replace('@layout outline', '@layout agenda')

const deck = (layout: string, themeRef = './themes/fictional/theme.koma') =>
  `===\ntheme: ${themeRef}\n===\n\n+++\n\n---\nlayout: ${layout}\n---\n\n[title: Fictional]\n[main: 1. One\n2. Two]\n`

const crlf = (text: string) => text.replaceAll('\n', '\r\n')

describe.each([
  ['LF', (text: string) => text],
  ['CRLF', crlf],
])('CLI-001, CLI-003: lint reads the deck-folder theme without a browser (%s)', (_, ends) => {
  it('a layout only the deck-folder theme has is known: no findings, exit 0', async () => {
    expect(theme).toContain('layout: agenda')
    const f = folder({
      'deck.koma': ends(deck('agenda')),
      'themes/fictional/theme.koma': ends(theme),
    })
    expect(await run(['lint', 'deck.koma', '--json'], f.e)).toBe(0)
    expect(f.findings()).toEqual([])
  })

  it('a layout the deck-folder theme does not have is an unknown layout', async () => {
    const f = folder({
      'deck.koma': ends(deck('missing')),
      'themes/fictional/theme.koma': ends(theme),
    })
    expect(await run(['lint', 'deck.koma', '--json'], f.e)).toBe(1)
    const codes = f.findings().map((finding) => finding.code)
    expect(codes).toContain('unknown-layout')
    expect(codes).not.toContain('theme-layout-unchecked')
  })

  it('a tag the deck-folder theme does not declare is an unknown tag, not unchecked', async () => {
    const f = folder({
      'deck.koma': ends(`${deck('agenda')}[lab-note: Fictional]\n`),
      'themes/fictional/theme.koma': ends(theme),
    })
    expect(await run(['lint', 'deck.koma', '--json'], f.e)).toBe(1)
    const codes = f.findings().map((finding) => finding.code)
    expect(codes).toContain('unknown-tag')
    expect(codes).not.toContain('theme-tag-unchecked')
  })

  it('a theme file that cannot be read leaves the layout unchecked and says so', async () => {
    const f = folder({ 'deck.koma': ends(deck('agenda')) })
    expect(await run(['lint', 'deck.koma', '--json'], f.e)).toBe(1)
    const unchecked = f.findings().find((finding) => finding.code === 'theme-layout-unchecked')
    expect(unchecked?.level).toBe('warning')
    expect(unchecked?.detail).toContain('./themes/fictional/theme.koma cannot be read')
  })

  it('a theme outside the deck folder is not read', async () => {
    const f = folder({
      'decks/deck.koma': ends(deck('agenda', '../themes/fictional/theme.koma')),
      'themes/fictional/theme.koma': ends(theme),
    })
    expect(await run(['lint', 'decks/deck.koma', '--json'], f.e)).toBe(1)
    expect(f.findings().map((finding) => finding.code)).toContain('theme-layout-unchecked')
  })

  it('a shipped theme named by name is checked as before', async () => {
    const known = folder({ 'deck.koma': ends(deck('outline', 'default')) })
    expect(await run(['lint', 'deck.koma', '--json'], known.e)).toBe(0)
    expect(known.findings()).toEqual([])
    const unknown = folder({ 'deck.koma': ends(deck('agenda', 'default')) })
    expect(await run(['lint', 'deck.koma', '--json'], unknown.e)).toBe(1)
    expect(unknown.findings().map((finding) => finding.code)).toContain('unknown-layout')
  })
})

it('CLI-003: check without --layout reads the deck-folder theme the same way', async () => {
  const f = folder({
    'deck.koma': deck('agenda'),
    'themes/fictional/theme.koma': theme,
  })
  await run(['check', 'deck.koma', '--json'], f.e)
  const codes = f.findings().map((finding) => finding.code)
  expect(codes).not.toContain('theme-layout-unchecked')
  expect(codes).not.toContain('unknown-layout')
})

describe('THM-002: a theme folder’s layouts/ is not read, and lint notes it', () => {
  const note = { level: 'note', code: 'theme-layouts-unused', detail: 'themes/fictional/layouts' }
  const html = '<div data-slot="body"></div>'

  it.each([
    ['a theme document', './themes/fictional/theme.koma', { 'themes/fictional/theme.koma': theme }],
    ['a theme folder', './themes/fictional', { 'themes/fictional/theme.koma': theme }],
    [
      'a CSS/JSON theme folder',
      './themes/fictional/',
      { 'themes/fictional/theme.css': '.slide {}', 'themes/fictional/theme.json': '{}' },
    ],
  ])('THM-002: %s with layouts/ gets one note, and lint still exits 0', async (_, ref, files) => {
    const source = deck('outline', ref)
    const without = folder({ 'deck.koma': source, ...files })
    const code = await run(['lint', 'deck.koma', '--json'], without.e)
    const before = without.findings()
    expect(before.map((finding) => finding.code)).not.toContain('theme-layouts-unused')
    const f = folder({
      'deck.koma': source,
      ...files,
      'themes/fictional/layouts/content.html': html,
      'themes/fictional/layouts/band.svg': '<svg/>',
    })
    expect(await run(['lint', 'deck.koma', '--json'], f.e)).toBe(code)
    // Nothing else changes: the layouts are not read, only noted.
    expect(f.findings()).toEqual([...before, expect.objectContaining(note)])
    expect((f.findings().at(-1) as { advice?: string })?.advice).toContain('theme.koma')
  })

  it('THM-002: a note is all a layouts/ folder adds, so lint exits 0', async () => {
    const f = folder({
      'deck.koma': deck('agenda'),
      'themes/fictional/theme.koma': theme,
      'themes/fictional/layouts/agenda.html': html,
    })
    expect(await run(['lint', 'deck.koma', '--json'], f.e)).toBe(0)
    expect(f.findings()).toEqual([expect.objectContaining(note)])
  })

  it('THM-002: check notes it too, and a note alone keeps its exit code 0', async () => {
    const formatted = standardForm(deck('agenda')).out
    const f = folder({
      'deck.koma': formatted,
      'themes/fictional/theme.koma': theme,
      'themes/fictional/layouts/agenda.html': html,
    })
    expect(await run(['check', 'deck.koma', '--json'], f.e)).toBe(0)
    expect(f.findings()).toEqual([expect.objectContaining(note)])
  })

  it('THM-002: a reference written with backslashes finds the same folder; another .koma is not a theme', async () => {
    const files = {
      'themes/fictional/theme.koma': theme,
      'themes/fictional/other.koma': theme,
      'themes/fictional/layouts/agenda.html': html,
    }
    const back = folder({
      'deck.koma': deck('agenda', '.\\themes\\fictional\\theme.koma'),
      ...files,
    })
    await run(['lint', 'deck.koma', '--json'], back.e)
    expect(back.findings()).toContainEqual(expect.objectContaining(note))
    const other = folder({ 'deck.koma': deck('agenda', './themes/fictional/other.koma'), ...files })
    await run(['lint', 'deck.koma', '--json'], other.e)
    expect(other.findings().map((finding) => finding.code)).not.toContain('theme-layouts-unused')
  })

  it('THM-002: a theme document linted itself notes the layouts/ beside it', async () => {
    const f = folder({
      'themes/fictional/theme.koma': theme,
      'themes/fictional/layouts/agenda.html': html,
    })
    await run(['lint', 'themes/fictional/theme.koma', '--json'], f.e)
    expect(f.findings()).toContainEqual(
      expect.objectContaining({ code: 'theme-layouts-unused', detail: 'layouts' }),
    )
  })

  it('THM-002: a deck with a shipped theme, a theme outside its folder or no layouts/ gets no note', async () => {
    for (const files of [
      { 'deck.koma': deck('outline', 'default'), 'layouts/content.html': html },
      {
        'decks/deck.koma': deck('agenda', '../themes/fictional/theme.koma'),
        'themes/fictional/layouts/agenda.html': html,
      },
      { 'deck.koma': deck('agenda'), 'themes/fictional/theme.koma': theme },
    ]) {
      const f = folder(files)
      const file = Object.keys(files).find((path) => path.endsWith('deck.koma')) ?? ''
      await run(['lint', file, '--json'], f.e)
      expect(f.findings().map((finding) => finding.code)).not.toContain('theme-layouts-unused')
    }
  })

  it('THM-002: a package’s theme with a layouts/ folder among its files gets the note', () => {
    const asset = (path: string) => ({ path, bytes: new TextEncoder().encode(html) })
    const pack = (paths: string[]) => ({
      version: '1',
      format: { bom: false, lineEnding: '\n' } as never,
      rawSource: '',
      text: '',
      assets: paths.map(asset),
    })
    const text = deck('outline', './assets/themes/fictional/theme.koma')
    const e = folder({}).e
    expect(
      unreadThemeLayouts(e, 'deck.komadoc', text, pack(['assets/themes/fictional/layouts/a.html'])),
    ).toEqual([
      { level: 'note', code: 'theme-layouts-unused', detail: 'assets/themes/fictional/layouts' },
    ])
    expect(
      unreadThemeLayouts(e, 'deck.komadoc', text, pack(['assets/themes/fictional/theme.koma'])),
    ).toEqual([])
  })
})
