import { describe, expect, it } from 'vitest'
import { paragraphCount, textRuns } from './pptx-text'

describe('LANG-011: PowerPoint list item line breaks', () => {
  it('keeps a multi-line list item as one bulleted paragraph with a soft break', () => {
    const item = {
      runs: [{ text: 'First line' }, { text: '\n' }, { text: 'Second line' }],
      fontSize: 24,
      spaceBefore: 0,
      list: 'bullet' as const,
      level: 0,
      indent: 30,
    }
    expect(paragraphCount(item)).toBe(1)
    const runs = textRuns([item])
    expect(runs).toHaveLength(2)
    expect(runs[0]?.text).toBe('First line')
    const firstOptions = runs[0]?.options
    expect(firstOptions && 'bullet' in firstOptions ? firstOptions.bullet : undefined).toBeTruthy()
    expect(runs[0]?.options.softBreakBefore).toBeUndefined()
    expect(runs[1]?.text).toBe('Second line')
    expect('bullet' in (runs[1]?.options ?? {})).toBe(false)
    expect(runs[1]?.options.softBreakBefore).toBe(true)
  })
})
