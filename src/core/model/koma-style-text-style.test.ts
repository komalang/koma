import { expect, it } from 'vitest'
import { compileKomaStyle } from './koma-style'

it('LANG-011: theme CSS has no text styles; an old @text-style rule is reported, not applied', () => {
  const compiled = compileKomaStyle('@text-style warning { color: red }', 'lab', 'theme')
  expect(compiled.problems).toEqual(['@text-style is not supported by this compiler'])
  expect(compiled.css).not.toContain('koma-text-style')
})
