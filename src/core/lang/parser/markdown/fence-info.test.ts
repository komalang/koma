import { expect, it } from 'vitest'
import { text, textOf } from '../../tree'
import { parseBlocks } from './markdown'

it('reads a fenced language and its options separately without changing the code', () => {
  const first = parseBlocks(['```ts {1|2-3} showLineNumbers', 'one', 'two', '```'])[0]
  expect(first?.head).toBe('pre')
  if (!first) throw Error('missing code fence')
  expect(text(first, 'lang')).toBe('ts')
  expect(text(first, 'meta')).toBe('{1|2-3} showLineNumbers')
  expect(textOf(first)).toBe('one\ntwo')
})

it('keeps fences with no language and those without options valid', () => {
  const [plain, python] = parseBlocks(['```', 'plain', '```', '```python', 'x', '```'])
  expect(plain && text(plain, 'lang')).toBeUndefined()
  expect(plain && text(plain, 'meta')).toBeUndefined()
  expect(python && text(python, 'lang')).toBe('python')
  expect(python && text(python, 'meta')).toBeUndefined()
})
