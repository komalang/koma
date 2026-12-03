import { expect, it } from 'vitest'
import { displayMathLine, verbatimLines } from './verbatim-lines'

it('BOX-012 LYT-005: a `+ ` or `- ` inside display math or code is written as it is, not an item', () => {
  expect(
    verbatimLines([
      'Before',
      '$$',
      'H = a',
      '  + b',
      '$$',
      '- item',
      '```',
      '- code',
      '```',
      '- item',
    ]),
  ).toEqual([false, true, true, true, true, false, true, true, true, false])
})

it('BOX-012: display math opens and closes as the reader reads it', () => {
  // `$$a$$` with text after is a paragraph, and a list after it is a list.
  expect(verbatimLines(['$$a$$ is the energy', '- one', '- two'])).toEqual([false, false, false])
  expect(verbatimLines(['$$x^2$$', '- one'])).toEqual([true, false])
  // Only `$$` alone closes the block, not a line that ends in `$$`.
  expect(verbatimLines(['$$', 'x = 1 \\quad $$', '- y', '$$', '- after'])).toEqual([
    true,
    true,
    true,
    true,
    false,
  ])
  // A code fence closes only on its own mark.
  expect(verbatimLines(['````', '```', '- in', '````', '- out'])).toEqual([
    true,
    true,
    true,
    true,
    false,
  ])
  expect(displayMathLine('  $$ ')).toBe(true)
  expect(displayMathLine('$$a$$ text')).toBe(false)
})
