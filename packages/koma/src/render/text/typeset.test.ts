import { describe, expect, it } from 'vitest'
import {
  KEPT_UNITS,
  keepHyphenated,
  keepUnits,
  splitClosing,
  splitOpening,
  splitPhrase,
} from './typeset'

describe('THM-001: typesetting as text is drawn', () => {
  it('keeps a number with its unit by a no-break space, and only for a kept unit', () => {
    expect(keepUnits('at 5.2 GHz and 20 mK')).toBe('at 5.2 GHz and 20 mK')
    expect(keepUnits('98 % of 40 ns, 3 dBm')).toBe('98 % of 40 ns, 3 dBm')
    // A word that only starts like a unit is left alone, as is a number with no unit.
    expect(keepUnits('3 Ms. Smith, 4 sites, 2 apples')).toBe('3 Ms. Smith, 4 sites, 2 apples')
    // A no-break space already written stays as it is.
    expect(keepUnits('7 GHz')).toBe('7 GHz')
    expect(KEPT_UNITS).toContain('μs')
  })

  it('splits the marks a formula keeps from the text round it', () => {
    expect(splitOpening('比は（')).toEqual(['比は', '（'])
    expect(splitOpening('比は')).toEqual(['比は', ''])
    expect(splitClosing('）、次に')).toEqual(['）、', '次に'])
    expect(splitClosing('次に')).toEqual(['', '次に'])
  })

  it('takes the one phrase just before a formula, across a space or a no-break space', () => {
    expect(splitPhrase('計算の端点：約 ')).toEqual(['計算の端点：', '約 '])
    expect(splitPhrase('計算の端点：約\u00a0')).toEqual(['計算の端点：', '約\u00a0'])
    expect(splitPhrase('温度は')).toEqual(['', '温度は'])
    expect(splitPhrase('The ratio is about ')).toEqual(['The ratio is ', 'about '])
    // A mark or a space alone is no phrase: the line may break there.
    expect(splitPhrase('端点：')).toEqual(['端点：', ''])
    expect(splitPhrase(' ')).toEqual([' ', ''])
    expect(splitPhrase('')).toEqual(['', ''])
  })
})

describe('THM-001: a Latin word in Japanese text is kept whole at its hyphens', () => {
  it('joins the hyphen to what follows it inside a Latin word only', () => {
    expect(keepHyphenated('heavy-hex 格子と 2-3 個と -x')).toBe('heavy-⁠hex 格子と 2-3 個と -x')
  })

  it('is applied to a paragraph written in Japanese, not to one in English', async () => {
    const { renderBlockNode } = await import('./text')
    const { readMarkdownContent } = await import('../../core/notes/read')
    const drawn = (text: string) =>
      readMarkdownContent(text)
        .map((block) => renderBlockNode(block, { text }, ''))
        .join('')
    expect(drawn('**heavy-hex** 格子を使う')).toContain('heavy-\u2060hex')
    expect(drawn('a heavy-hex lattice')).not.toContain('\u2060')
  })
})

describe('THM-001: a number stays with the Japanese counter after it', () => {
  it('makes the space a no-break space, or joins them where none is written', () => {
    expect(keepUnits('パルスを 2 回、3 本、8 割、2 倍、1 時間')).toBe(
      'パルスを 2 回、3 本、8 割、2 倍、1 時間',
    )
    expect(keepUnits('2回と10本')).toBe('2⁠回と10⁠本')
    expect(keepUnits('2 つ')).toBe('2 つ')
  })
})
