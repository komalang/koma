import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, expectTypeOf, it } from 'vitest'
import type * as Api from '../index'
import { applyChanges, formatKoma } from './core/lang/format'
import { readKomaTheme } from './core/lang/semantics/pages/koma-theme'
import { readText } from './core/lang/text'
import { shippedThemeSource } from './core/model/themes/official-themes'
import { DEFAULT_THEME } from './core/model/themes/theme'
import * as koma from './koma'
import { AST_VERSION, format, formatEdits, lint, parse } from './koma'

/** Every deck in `examples/`. */
function decks(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return decks(path)
    return name.endsWith('.koma') ? [path] : []
  })
}

describe('the language as a library (docs/distribution.md)', () => {
  const messy = '===\ntitle: Talk\n===\n+++\n[title  : Why echoes]\n[box #memo x=60%: Check]\n'

  it('CLI-011: parse gives the Koma AST with source positions', () => {
    const tree = parse(messy)
    expect(tree.type).toBe('root')
    expect(tree.position.start).toEqual({ line: 1, column: 1, offset: 0 })
    expect(tree.position.end.offset).toBe(messy.length)
  })

  it('CLI-004: format gives the standard form, the one the app writes, the same answer twice', () => {
    const tidy = format(messy)
    expect(tidy).toBe(applyChanges(messy, formatKoma(messy).changes))
    expect(tidy).toContain('[title: Why echoes]\n')
    expect(format(tidy)).toBe(tidy)
  })

  it('CLI-003: lint gives what the linter finds, with the one fix it is sure of', () => {
    expect(lint(format(messy)).filter((f) => f.level !== 'note')).toEqual([])
    expect(lint('+++\n\n[title Why echoes]\n')).toContainEqual(
      expect.objectContaining({ code: 'missing-colon', fix: expect.any(Object) }),
    )
  })

  it('CLI-003 REL-004: lint reads once what the app reads with the official theme, deck by deck', () => {
    for (const path of decks('examples')) {
      const source = readFileSync(path, 'utf8')
      const theme = shippedThemeSource(readText(source).settings.theme ?? DEFAULT_THEME)
      const official = theme === undefined ? undefined : readKomaTheme(theme)
      expect(lint(source), path).toEqual(
        readText(source, official?.komaLayouts, official?.komaTags).findings,
      )
    }
  })
})

describe('REL-004: the 0.2 contracts for editors and external themes (AGE-1171)', () => {
  const worksheet = (name: string) => readFileSync(join('examples/worksheet', name), 'utf8')
  const themeSource = worksheet('themes/worksheet/theme.koma')

  it('LANG-019: formatEdits gives the changes format makes, whole or for a selection', () => {
    const sources = [
      '===\ntitle: Talk\n===\n+++\n[title  : Why echoes]\n[box #memo x=60%: Check]\n',
      '\ufeff+++\r\n[title  : 潮の名前 😀]\r\n[box  : Kelp]\r\n',
      '+++\r[title  : Lone CR]\r',
      worksheet('worksheet.koma'),
    ]
    for (const source of sources) {
      const whole = formatEdits(source)
      expect(whole).toEqual(formatKoma(source))
      expect(applyChanges(source, whole.changes)).toBe(format(source))
      const at = source.indexOf('[box')
      if (at < 0) continue
      const selection = { from: at, to: at + 4 }
      expect(formatEdits(source, selection)).toEqual(formatKoma(source, selection))
    }
    const unreadable = '===\ntitle: [unclosed\n===\n+++\n[title  : Kept]\n'
    expect(formatEdits(unreadable)).toEqual(formatKoma(unreadable))
  })

  it('CLI-003: lint with themeSource reads the source against that theme, as the app does', () => {
    const theme = readKomaTheme(themeSource)
    for (const name of ['worksheet.koma', 'worksheet.ja.koma']) {
      const source = worksheet(name)
      expect(lint(source, { themeSource }), name).toEqual(
        readText(source, theme.komaLayouts, theme.komaTags).findings,
      )
    }
    // A tag only the theme declares is known with it and unknown without it.
    const deck = '+++\n[ws-note: Bring a ruler]\n'
    const codes = (findings: readonly { code: string }[]) => findings.map((f) => f.code)
    expect(codes(lint(deck, { themeSource }))).not.toEqual(codes(lint(deck)))
    expect(lint(deck, { themeSource })).toEqual(
      readText(deck, theme.komaLayouts, theme.komaTags).findings,
    )
    // Without options, and with no theme given, lint is what it was.
    expect(lint(deck, {})).toEqual(lint(deck))
  })
})

describe('REL-004: the declared library surface, packages/koma/index.d.ts', () => {
  it('declares exactly what the library exports at run time', () => {
    const declared = [
      ...readFileSync('packages/koma/index.d.ts', 'utf8').matchAll(
        /^export declare (?:function|const) (\w+)/gm,
      ),
    ].map((match) => match[1])
    expect(declared.sort()).toEqual(Object.keys(koma).sort())
    expect(AST_VERSION).toBe(1)
  })

  it('gives what it declares: each function fits its declaration, the tree its node types', () => {
    expectTypeOf(parse).toMatchTypeOf<typeof Api.parse>()
    expectTypeOf(lint).toMatchTypeOf<typeof Api.lint>()
    expectTypeOf(format).toMatchTypeOf<typeof Api.format>()
    expectTypeOf(formatEdits).toMatchTypeOf<typeof Api.formatEdits>()
    expectTypeOf<typeof AST_VERSION>().toEqualTypeOf<typeof Api.AST_VERSION>()
    const tree: Api.Root = parse('+++\n[box #a x=(1, 2): Kelp]\n')
    expect(tree.children.map((child) => child.type)).toEqual(['page'])
  })
})
