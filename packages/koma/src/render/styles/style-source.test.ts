import { expect, it } from 'vitest'
import { tokenize } from '../../core/lang/tokens'
import { colorStyleTokens } from './style-source'

it('LANG-018: only a quoted style value gives CSS roles and escaped quotes keep their boundaries', () => {
  const source =
    '[box style="font-family: \\"A; B\\"; color: #1aa; width: calc(100% - 2em)!important; background: var(--navy)" alt="var(--other)": CSS]'
  const tokens = colorStyleTokens(source, tokenize(source))
  const tagAt = (word: string) => {
    const from = source.indexOf(word)
    return tokens.find((token) => token.from <= from && token.to > from)?.tag
  }
  expect(tagAt('font-family')).toBe('css-property')
  expect(tagAt('A; B')).toBe('css-value')
  expect(tagAt('#1aa')).toBe('css-color')
  expect(tagAt('calc')).toBe('css-function')
  expect(tagAt('2em')).toBe('css-number')
  expect(tagAt('!important')).toBe('css-important')
  expect(tagAt('--navy')).toBe('css-variable')
  expect(tagAt('; color')).toBe('css-punctuation')
  expect(tagAt('var(--other)')).toBe('attr-string')
})
