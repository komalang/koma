import { describe, expect, it } from 'vitest'
import { cssClassNames, unknownTextClasses } from '../lang/format/text-classes'
import { readText } from '../lang/text'
import { buildDeck } from './deck'

const unknown = (source: string) =>
  buildDeck(source)
    .findings.filter((f) => f.code === 'unknown-class')
    .map((f) => [f.detail, f.level, f.line, f.range && source.slice(f.range.from, f.range.to)])

describe('LANG-011: a class on text no style sheet draws is said', () => {
  it('the shipped themes draw .chip, so it says nothing', () => {
    for (const theme of ['default', 'talk', 'report'])
      expect(unknown(`===\ntheme: ${theme}\n===\n[main: a [new]{.chip}]\n`)).toEqual([])
    expect(unknown('[main: a [new]{.chip}]\n')).toEqual([])
  })

  it('a class no sheet names is a warning at the class, and the text is drawn as it is', () => {
    const source = '[main:\n  a [new]{.chip .nowhere}\n]\n'
    expect(unknown(source)).toEqual([['nowhere', 'warning', 2, '.nowhere']])
    expect(unknown('[main: [x]{.lost}]\n')).toEqual([['lost', 'warning', 1, '.lost']])
    // Said on the line it is written on, whatever the line endings above it.
    const later = '[title: T]\r\n\r\n[main:\r\n  a\r\n  b [x]{.far}\r\n]\r\n'
    expect(unknown(later)).toEqual([['far', 'warning', 5, '.far']])
  })

  it('a class the deck’s css: names is known, whatever selector names it', () => {
    for (const rule of ['.mine { color: red; }', 'span.mine { color: red; }', 'box .mine {}'])
      expect(unknown(`===\ncss: |\n  ${rule}\n===\n[main: a [x]{.mine}]\n`)).toEqual([])
  })

  it('a theme this build does not read is not checked here', () => {
    expect(unknown('===\ntheme: ./themes/own/theme.koma\n===\n[main: [x]{.mine}]\n')).toEqual([])
  })

  it('external css: files are checked when cssFiles is provided and skipped when unread', () => {
    const src = '===\ncss: style.css\n===\n[main: [a]{.bar} [b]{.typo}]\n'
    expect(unknown(src)).toEqual([])
    const cssFiles = new Map([['style.css', '.bar { color: red; }\n']])
    const found = buildDeck(src, undefined, { cssFiles })
      .findings.filter((f) => f.code === 'unknown-class')
      .map((f) => f.detail)
    expect(found).toEqual(['typo'])
  })

  it('reads class names from Koma CSS, layouts and all', () => {
    expect([
      ...cssClassNames('@layout cover { title.big { x: 1 } }\npage.dark {}\n.a, .b {}'),
    ]).toEqual(['big', 'dark', 'a', 'b'])
    expect(cssClassNames('this is { not css')).toBeDefined()
  })

  it('says each unknown class once per place it is written', () => {
    const source = '[main: [a]{.x} [b]{.x}]\n'
    expect(unknownTextClasses(readText(source).tree, source, ['']).map((f) => f.range)).toEqual([
      { from: 11, to: 13 },
      { from: 19, to: 21 },
    ])
  })
})
