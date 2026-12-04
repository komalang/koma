import { expect, it, vi } from 'vitest'
import * as scanner from '../parser/lines'
import { readText } from '../text'
import { direct, directText, readThrough, resolveCopy } from './read.test-util'

it('LANG-024 LANG-013 projects root definitions with one scan without changing labels, positions or page resolution', () => {
  for (const fixture of [
    '[main: Text[^AM1] and missing[^none]]\n[^AM1]: 😀é **Note**\n[^AM1]: Duplicate\n+++\n\n[main: Other[^AM1]]\n[^AM1]: Other page\n',
    '[^😀]: Unicode label\n[^empty]:\n  [^12]: Indented\n[main: Label[^😀]]\n',
    '[main:\n  ```\n  [^code]: literal\n  ```\n  Text[^ok]\n]\n[^ok]: Public\n"""\n[^private]: Not a page footnote\n"""\n',
  ])
    for (const nl of ['\n', '\r\n']) {
      const source = `\ufeff${fixture.replaceAll('\n', nl)}`
      const expected = direct(source)
      const spy = vi.spyOn(scanner, 'scanLines')
      try {
        const result = readThrough(source)
        expect(spy).toHaveBeenCalledTimes(1)
        expect(result.written).toEqual(expected)
        expect(resolveCopy(result)).toEqual(directText(source))
        expect(readText(source)).toEqual(directText(source))
        expect(JSON.parse(JSON.stringify(result.syntax))).toEqual(result.syntax)
      } finally {
        spy.mockRestore()
      }
    }
})

it('LANG-024 LANG-006 keeps incomplete definitions and unclosed protected input on the safe fallback', () => {
  for (const source of [
    '[^bad id]: Kept\n',
    '[^id] missing colon\n',
    '[^id: Missing bracket\n',
    '[^id]: Good\nUnplaced continuation\n',
    '```\n[^code]: Literal\n',
    ':::\n[^css]: Protected\n',
  ]) {
    const result = readThrough(source)
    expect(result.written).toEqual(direct(source))
    expect(readText(source)).toEqual(directText(source))
  }
})
