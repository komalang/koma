import { describe, expect, it } from 'vitest'
import { codeOptions } from './code-lines'

describe('code block options', () => {
  it('CODE-001: reads the lines to emphasise after the language name', () => {
    expect(codeOptions('{2,4-5}').focus).toEqual([[2, 4, 5]])
    expect(codeOptions('{ 3 }').focus).toEqual([[3]])
    expect(codeOptions('').focus).toEqual([])
    // Steps for presenting come apart at `|`.
    expect(codeOptions('{1|2-3|5}').focus).toEqual([[1], [2, 3], [5]])
    // Something that is not a line list is left alone.
    expect(codeOptions('{x}').focus).toEqual([])
  })
})
