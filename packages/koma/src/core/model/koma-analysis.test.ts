import { expect, it } from 'vitest'
import { analyzeSource, parseKoma } from '../lang/parser'
import { buildDeck } from './deck'
import { komaAnalysisOf } from './deck-build'

function freeze(value: unknown): void {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return
  for (const item of Object.values(value)) freeze(item)
  Object.freeze(value)
}

it.each([
  '﻿===\r\ntitle: 😀é\r\n===\r\n[title: First]\r\n+++\r\n[title: Second]\r\n',
  '===\ncss: |\n  title { color:red; }\n===\n[title: First]\n+++\n[title: Second]\n',
  '[box:\n  [main: **Text** and $x$]\n]\n"""\nPrivate notes\n"""\n',
  '[main: Ref[^A].]\n[^A]: Definition.\n+++\n[main: Ref[^A].]\n[^A]: Another.\n',
  '[box:\n  [main: Keep]\n+++\n[title: Recovery]\n',
  '[title: Keep]\n:::\nbody {color: red}\n',
  '===\rtitle: Keep\r===\r[title: Recovery]\r',
])(
  'LANG-003 LANG-013 LANG-018: frozen authored results survive semantic rebasing and reuse for %j',
  (source) => {
    const analysis = analyzeSource(source)
    const before = JSON.stringify(analysis.scanned)
    freeze(analysis.scanned)
    // Build the semantic model before asking for syntax, just like the live editor.
    const deck = buildDeck(source, undefined, { komaAnalysis: analysis })
    expect(deck).toEqual(buildDeck(source, undefined))
    expect(komaAnalysisOf(deck)).toBe(analysis)
    expect(JSON.stringify(analysis.scanned)).toBe(before)
    const tree = analysis.tree
    expect(tree).toEqual(parseKoma(source))
    freeze(tree)
    expect(buildDeck(source, undefined, { komaAnalysis: analysis })).toEqual(deck)
    expect(analysis.tree).toBe(tree)
  },
)
