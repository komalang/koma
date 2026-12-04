import { expect, it, vi } from 'vitest'
import { parseKoma, parseWithDiagnostics } from '../parser'
import * as scanner from '../parser/lines'
import { readText } from '../text'
import { direct, directText, readThrough, resolveCopy } from './read.test-util'
import { walkAst } from './tree'

it('LANG-002 LANG-020 LANG-013 projects deck CSS as part of its settings, with exact UTF-16 ranges', () => {
  for (const fixture of [
    '===\ncss: |\n  /* 😀é */\n  title { color: red; }\n===\n[main: Public]\n',
    '===\ntitle: Sample\ncss:\n  - |\n    title { color: red; }\n     page.wide { color: blue; }\n  - styles/deck.css\n===\n+++\n---\nlayout: content\nclass: wide\n---\n[main:\n  ```css\n  :::\n  color: green;\n  :::\n  ```\n]\n',
  ])
    for (const nl of ['\n', '\r\n']) {
      const source = `﻿${fixture.replaceAll('\n', nl)}`
      const spy = vi.spyOn(scanner, 'scanLines')
      try {
        const actual = readThrough(source)
        expect(spy).toHaveBeenCalledTimes(1)
        expect(actual.written).toEqual(direct(source))
        expect(resolveCopy(actual)).toEqual(directText(source))
        expect(readText(source)).toEqual(directText(source))
        expect(JSON.parse(JSON.stringify(actual.syntax))).toEqual(actual.syntax)
        // There is no CSS node: the CSS is a value of the deck's settings.
        const nodes = [...walkAst(actual.syntax)]
        expect(nodes.some((node) => node.type === ('css' as string))).toBe(false)
        const settings = nodes.filter((node) => node.type === 'settings')
        expect(settings[0]?.type === 'settings' ? settings[0].scope : undefined).toBe('document')
      } finally {
        spy.mockRestore()
      }
    }
})

it('LANG-002 keeps `:::` blocks and raw footnotes on the diagnosed fallback', () => {
  for (const source of [
    ':::\ntitle { color: red; }\n:::\n[main: Public]\n',
    ':::\ntitle { color: red; }\n+++\n\n[main: Next]\n',
    '[main: Public]\n:::\ntitle { color: red; }\n:::\n',
    '[main: Public]\n[^bad id]: Raw definition\n',
  ]) {
    const syntax = parseWithDiagnostics(source)
    const actual = readThrough(source)
    expect(readText(source)).toEqual(directText(source))
    expect(actual.written).toEqual(direct(source))
    expect(parseKoma(source)).toEqual(syntax.tree)
    if (source.includes(':::'))
      expect(actual.written.findings.some((f) => f.code === 'misplaced-scoped-block')).toBe(true)
  }
})
