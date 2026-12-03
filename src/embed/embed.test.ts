import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { wordFinding } from '../core/findings/word-finding'
import { checkFindings, diagnose } from './diagnostics'
import { sayFinding } from './finding-words'
import { frameAddress, parentOriginOf, targetOf } from './protocol'
import { declarations, tokenSheet } from './sheet'
import { dedent, outline } from './source'

const tokens = readFileSync(
  new URL('../render/styles/interface-tokens.css', import.meta.url),
  'utf8',
)
const values = (block: string) =>
  new Map(
    [...block.matchAll(/(--ui-[\w-]+):\s*([^;]+);/g)].map((m) => [m[1] as string, m[2]?.trim()]),
  )

describe('EMB-001: the embeds colour Koma with the app’s own tokens', () => {
  it('reads every syntax colour, light and dark, from the app’s tokens.css', () => {
    const sheet = tokenSheet(tokens)
    const light = values(declarations(tokens, ':root'))
    const dark = values(declarations(tokens, ':root[data-appearance="dark"]'))
    const syntax = [...light.keys()].filter((name) => name.startsWith('--ui-syntax-'))
    expect(syntax.length).toBeGreaterThan(10)
    const [host = '', media = ''] = sheet.split('@media')
    const fixed = sheet.slice(sheet.indexOf(':host([appearance="dark"])'))
    for (const name of syntax) {
      expect(host).toContain(`${name}: ${light.get(name)};`)
      expect(media).toContain(`${name}: ${dark.get(name)};`)
      expect(fixed).toContain(`${name}: ${dark.get(name)};`)
    }
  })

  it('follows the reader’s dark preference unless appearance fixes one', () => {
    const sheet = tokenSheet(tokens)
    expect(sheet).toContain(
      '@media (prefers-color-scheme: dark) { :host(:not([appearance="light"]))',
    )
    expect(sheet).toContain(':host([appearance="dark"])')
  })
})

describe('EMB-001: what koma check finds is said in the app’s words', () => {
  it('names a finding the source pane names, with its line', () => {
    const text = '+++\n\n[title Koma]\n'
    const finding = checkFindings(text).find((f) => f.code === 'missing-colon')
    expect(finding).toBeDefined()
    for (const locale of ['en', 'ja'] as const)
      expect(diagnose(text, locale)).toContainEqual({
        level: finding?.level,
        line: finding?.line,
        text: sayFinding(locale)('settingsProblemLine', {
          line: finding?.line ?? 0,
          detail: sayFinding(locale)('missingColonTitle'),
        }),
      })
  })

  it('says a layout finding as the toolbar does and any other in its sentence, with its line', () => {
    expect(
      wordFinding({ level: 'warning', code: 'unknown-layout', detail: 'pair' }, sayFinding('en')),
    ).toBe(
      'This theme has no layout by this name, so the page is laid out as content. Use cover, section, content, blank or a layout the theme defines. Details: pair',
    )
    expect(wordFinding({ level: 'error', code: 'unclosed-notes', line: 4 }, sayFinding('ja'))).toBe(
      sayFinding('ja')('settingsProblemLine', {
        line: 4,
        detail: sayFinding('ja')('unclosedNotesTitle'),
      }),
    )
  })

  it('finds nothing in a clean sample and never lists notes', () => {
    expect(diagnose('[title: A shared language]\n', 'en')).toEqual([])
    const notes = checkFindings('[title: A]\n').filter((f) => f.level === 'note')
    for (const note of notes)
      expect(diagnose('[title: A]\n', 'en').map((d) => d.text)).not.toContain(
        wordFinding(note, sayFinding('en')),
      )
  })
})

describe('EMB-001: inline text', () => {
  it('drops the indentation it shares with the page’s markup', () => {
    expect(dedent('\n    [title: A]\n    [main:\n      b\n    ]\n  ')).toBe(
      '[title: A]\n[main:\n  b\n]',
    )
  })
})

describe('EMB-001: the pages before drawing', () => {
  it('counts the pages at each +++ and reads the page size', () => {
    expect(outline('[title: A]\n\n+++\n\n[title: B]\n')).toEqual({ pages: 2, ratio: 16 / 9 })
    expect(outline('===\nsize: 4:3\n===\n[title: A]\n').ratio).toBeCloseTo(4 / 3)
  })
})

describe('EMB-003: the drawing frame talks to a page on another origin', () => {
  it('names the embedding page in the frame’s address, and reads it back', () => {
    const address = frameAddress(
      'https://assets.example.test/koma/frame.html',
      'https://blog.example.test',
    )
    expect(address).toBe(
      'https://assets.example.test/koma/frame.html#parent=https%3A%2F%2Fblog.example.test',
    )
    expect(parentOriginOf(new URL(address).hash, 'https://assets.example.test')).toBe(
      'https://blog.example.test',
    )
    // An address already carrying a fragment is given the page’s origin in its place.
    expect(frameAddress('https://a.example.test/frame.html#old', 'https://b.example.test')).toBe(
      'https://a.example.test/frame.html#parent=https%3A%2F%2Fb.example.test',
    )
  })

  it('falls back to the frame’s own origin when the address names none, or garbles it', () => {
    const own = 'https://assets.example.test'
    expect(parentOriginOf('', own)).toBe(own)
    expect(parentOriginOf('#page=2', own)).toBe(own)
    expect(parentOriginOf('#parent=', own)).toBe(own)
    expect(parentOriginOf('#parent=%E0%A4%A', own)).toBe(own)
    // EMB-003: only `null` or a real http(s) origin is trusted as the parent.
    expect(parentOriginOf('#parent=*', own)).toBe(own)
    expect(parentOriginOf('#parent=javascript%3Aalert(1)', own)).toBe(own)
    expect(parentOriginOf('#parent=https%3A%2F%2Fcourse.example.test%2Fpath', own)).toBe(own)
    expect(parentOriginOf('#parent=null', own)).toBe('null')
    expect(parentOriginOf('#parent=https%3A%2F%2Fcourse.example.test', own)).toBe(
      'https://course.example.test',
    )
  })

  it('posts to the named origin, and to any only for an opaque one', () => {
    expect(targetOf('https://blog.example.test')).toBe('https://blog.example.test')
    expect(targetOf('null')).toBe('*')
  })
})
