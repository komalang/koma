/**
 * THM-005: a rule a folder theme's CSS may not use is left out alone and said at its line, on
 * every path that reads the theme; the rest of the theme, its custom tags among them, applies.
 */
import { describe, expect, it } from 'vitest'
import { readThemeFolder } from '../core/model/themes/theme-folder'
import { collectThemePackage } from '../core/model/themes/theme-package'
import { standardForm } from './commands/common'
import { sourceFindings } from './commands/lint'
import { type Env, run } from './koma'

/** A deck folder held in memory; reads go through `read` and `exists` (no browser). */
function folder(files: Record<string, string>, exportDeck?: Env['exportDeck']) {
  const disk = new Map(Object.entries(files).map(([k, v]) => [k, new TextEncoder().encode(v)]))
  const out: string[] = []
  const e: Env = {
    read: (path) => {
      const bytes = disk.get(path)
      if (!bytes) throw Object.assign(new Error(`no such file: ${path}`), { code: 'ENOENT' })
      return bytes
    },
    exists: (path) => disk.has(path) || [...disk.keys()].some((key) => key.startsWith(`${path}/`)),
    write: () => {
      throw new Error('a check writes nothing here')
    },
    stdout: (text) => void out.push(text),
    stderr: () => {},
    makeFolder: () => {},
    ...(exportDeck ? { exportDeck } : {}),
  }
  return {
    e,
    findings: () =>
      JSON.parse(out.join('')).findings as {
        code: string
        level: string
        line?: number
        detail?: string
      }[],
  }
}

const tidy = (text: string) => standardForm(text, false).out

/** A fictional theme: one custom tag, one rule for it, and one rule with an unsupported selector. */
const THEME = tidy(
  [
    '===',
    'title: Lab',
    'tags:',
    '  lab-note: {extends: box}',
    'css: |',
    '  page { --koma-primary: #224466; }',
    '  lab-note { color: #123456; }',
    '  lab-note:hover { color: #aa0000; }',
    '===',
    '',
    '+++',
    '',
    '---',
    'layout: plain',
    '---',
    '',
    '[title x=5% y=5% w=90% h=10%: Example]',
    '[main x=5% y=20% w=90% h=70%: Body]',
    '',
  ].join('\n'),
)
const BAD_LINE = THEME.split('\n').findIndex((line) => line.includes('lab-note:hover')) + 1
const DECK = tidy(
  '===\ntheme: ./themes/lab\n===\n\n+++\n\n[title: Fictional]\n[main:\n  [lab-note: A fictional note]\n]\n',
)
const DETAIL = 'Unsupported Koma selector: lab-note:hover'

describe('THM-005: one unsupported rule in a folder theme', () => {
  it('is said at its line in theme.koma, and the rest of the theme applies', () => {
    expect(BAD_LINE).toBe(8)
    const theme = readThemeFolder('lab', {
      text: new Map([['theme.koma', THEME]]),
      assets: new Map(),
    })
    if ('error' in theme) throw Error(theme.error)
    expect(theme.problems).toEqual([`theme.koma: line ${BAD_LINE}: CSS: ${DETAIL}`])
    expect(theme.leftOut).toEqual([{ problem: theme.problems[0] }])
    expect(theme.komaTags).toHaveProperty('lab-note')
    expect(theme.css).toContain('{color:#123456}')
    expect(theme.css).toContain('--koma-primary:#224466')
    expect(theme.css).not.toContain('#aa0000')
  })

  it('CLI-003, CLI-010: koma check theme.koma says it at the rule and exits 1', async () => {
    const f = folder({ 'themes/lab/theme.koma': THEME })
    expect(await run(['check', 'themes/lab/theme.koma', '--json'], f.e)).toBe(1)
    expect(f.findings()).toEqual([
      { level: 'warning', code: 'theme-css', line: BAD_LINE, detail: DETAIL },
    ])
    const plain = folder({ 'themes/lab/theme.koma': THEME })
    expect(await run(['lint', 'themes/lab/theme.koma', '--json'], plain.e)).toBe(1)
    expect(plain.findings()).toEqual(f.findings())
  })

  it('CLI-003, CLI-010: koma check deck.koma says it at theme: with the theme file and line', async () => {
    const f = folder({ 'deck.koma': DECK, 'themes/lab/theme.koma': THEME })
    expect(await run(['check', 'deck.koma', '--json'], f.e)).toBe(1)
    // The valid custom tag is known: no unknown or unchecked tag.
    expect(f.findings()).toEqual([
      {
        level: 'warning',
        code: 'theme-css',
        line: 2,
        detail: `themes/lab/theme.koma:${BAD_LINE}: ${DETAIL}`,
      },
    ])
  })

  it('CLI-018: the language server reads the same findings', async () => {
    const f = folder({ 'deck.koma': DECK, 'themes/lab/theme.koma': THEME })
    const found = await sourceFindings(f.e, 'deck.koma', DECK)
    expect(found).toContainEqual({
      level: 'warning',
      code: 'theme-css',
      line: 2,
      detail: `themes/lab/theme.koma:${BAD_LINE}: ${DETAIL}`,
    })
    expect(found.map((finding) => finding.code)).not.toContain('unknown-tag')
  })

  it('CLI-008: check --layout says it once, at its place, and keeps the theme tags', async () => {
    const jobs: unknown[] = []
    const f = folder({ 'deck.koma': DECK, 'themes/lab/theme.koma': THEME }, async (job) => {
      jobs.push(job)
      // The drawing says the left-out rule without a place, and finds nothing else.
      return {
        problems: [{ code: 'theme-css', detail: `theme.koma: line ${BAD_LINE}: CSS: ${DETAIL}` }],
        findings: [],
      }
    })
    expect(await run(['check', 'deck.koma', '--layout', '--json'], f.e)).toBe(1)
    expect(jobs).toHaveLength(1)
    expect(f.findings()).toEqual([
      {
        level: 'warning',
        code: 'theme-css',
        line: 2,
        detail: `themes/lab/theme.koma:${BAD_LINE}: ${DETAIL}`,
      },
    ])
  })

  it('CLI-008: when the drawing stops early, the theme still resolves the custom tags', async () => {
    const f = folder({ 'deck.koma': DECK, 'themes/lab/theme.koma': THEME }, async () => ({
      problems: [{ code: 'theme-folder', detail: 'fictional theme problem' }],
    }))
    expect(await run(['check', 'deck.koma', '--layout', '--json'], f.e)).toBe(1)
    expect(f.findings().map((finding) => finding.code)).not.toContain('unknown-tag')
  })

  it('a style sheet the theme names is said with its own name and line, at css:', async () => {
    const theme = THEME.replace(/css: \|\n(?: {2}.*\n)+/, 'css: lab.css\n')
    const css = 'lab-note { color: #123456; }\nlab-note:hover { color: #aa0000; }\n'
    const f = folder({ 'themes/lab/theme.koma': theme, 'themes/lab/lab.css': css })
    expect(await run(['check', 'themes/lab/theme.koma', '--json'], f.e)).toBe(1)
    const line = theme.split('\n').findIndex((text) => text.startsWith('css:')) + 1
    expect(f.findings()).toEqual([
      { level: 'warning', code: 'theme-css', line, detail: `lab.css:2: ${DETAIL}` },
    ])
    const deck = folder({
      'deck.koma': DECK,
      'themes/lab/theme.koma': theme,
      'themes/lab/lab.css': css,
    })
    expect(await run(['check', 'deck.koma', '--json'], deck.e)).toBe(1)
    expect(deck.findings()).toEqual([
      { level: 'warning', code: 'theme-css', line: 2, detail: `themes/lab/lab.css:2: ${DETAIL}` },
    ])
    const read = readThemeFolder('lab', {
      text: new Map([
        ['theme.koma', theme],
        ['lab.css', css],
      ]),
      assets: new Map(),
    })
    if ('error' in read) throw Error(read.error)
    expect(read.problems).toEqual([`lab.css: line 2: CSS: ${DETAIL}`])
  })

  it('text the CSS parser cannot read is said and left out; the rules around it apply', () => {
    const theme = THEME.replace('lab-note:hover { color: #aa0000; }', 'lab-note { color red; }')
    const read = readThemeFolder('lab', {
      text: new Map([['theme.koma', theme]]),
      assets: new Map(),
    })
    if ('error' in read) throw Error(read.error)
    expect(read.problems).toHaveLength(1)
    expect(read.problems[0]).toMatch(new RegExp(`^theme\\.koma: line ${BAD_LINE}: CSS: `))
    expect(read.css).toContain('{color:#123456}')
    expect(read.css).not.toContain('color red')
  })

  it('THM-002: a theme with a rule left out for its selector is still packaged whole', () => {
    const bytes = new TextEncoder().encode(THEME)
    const files = collectThemePackage('themes/lab/theme.koma', {
      approvedRaw: new Map([['themes/lab/theme.koma', bytes]]),
    })
    expect(files.map((file) => file.path)).toContain('themes/lab/theme.koma')
  })
})
