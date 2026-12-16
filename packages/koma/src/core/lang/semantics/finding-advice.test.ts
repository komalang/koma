import { describe, expect, it } from 'vitest'
import { FINDING_CODES } from '../core'
import { findingAdvice } from './finding-advice'

describe('CLI-001, LANG-018: each finding says how to fix it', () => {
  it('has advice for every code the source can report', () => {
    const without = FINDING_CODES.filter((code) => !findingAdvice({ code }))
    expect(without).toEqual([])
  })

  it('INS-004: a line end in another unit is told to be px, the only unit it takes', () => {
    expect(findingAdvice({ code: 'bad-unit', detail: 'x1' })).toBe('write x1 in px, as x1=400px')
    expect(findingAdvice({ code: 'bad-unit', detail: 'w' })).toBe('write w in % or px, as w=40%')
  })

  it('names the attribute, value form or element the detail gives', () => {
    expect(findingAdvice({ code: 'missing-unit', detail: 'x' })).toBe(
      'write x with % or px, as x=40%',
    )
    expect(findingAdvice({ code: 'bad-value', detail: 'step' })).toBe(
      'write step as a whole number from 1, as step=2',
    )
    expect(findingAdvice({ code: 'bad-value', detail: 'figure src' })).toBe(
      'write src as the path of the file, as src=figs/plot.svg',
    )
    expect(findingAdvice({ code: 'duplicate-footnote', detail: 'a' })).toBe(
      'remove or rename one of the two [^a]',
    )
    expect(findingAdvice({ code: 'unclosed-fence', detail: '```' })).toBe(
      'close it with ``` on a line of its own',
    )
    expect(findingAdvice({ code: 'text-overlap', detail: '#memo overlaps references' })).toBe(
      'shorten the text, or move its box up, so it ends above references',
    )
  })

  it('CLI-010: says which check --write makes the one sure fix, and only when there is one', () => {
    const fix = { from: 0, to: 0, insert: ':' }
    // A fix that may change the meaning is made with --unsafe; a safe one by --write alone.
    expect(findingAdvice({ code: 'missing-colon', fix })).toMatch(
      /; check --write --unsafe adds the “:”$/,
    )
    expect(findingAdvice({ code: 'missing-colon' })).not.toMatch(/check --write/)
    expect(findingAdvice({ code: 'tab-indent', fix })).toMatch(
      /check --write --unsafe replaces the tabs/,
    )
    expect(findingAdvice({ code: 'line-no-height', fix })).toMatch(/; check --write removes h$/)
    expect(findingAdvice({ code: 'presentation-attribute', detail: 'color' })).toBe(
      'move color into style, as style="color: …"',
    )
  })

  it('LANG-034, FP-029: a split caption with no fix says where to move it and shows how', () => {
    const fix = { from: 0, to: 0, insert: '' }
    expect(findingAdvice({ code: 'figure-caption-split', fix })).toBe(
      'write the caption in one place, before or after what the figure shows; check --write --unsafe moves it after',
    )
    const manual = findingAdvice({ code: 'figure-caption-split', detail: 'opening-line' })
    expect(manual).toMatch(/^the caption starts on the \[figure: line and has no fix; /)
    expect(manual).toContain(
      '[figure: Before / [image:] / After] becomes [figure: / [image:] / Before / After]',
    )
    expect(manual).not.toMatch(/check --write/)
  })

  it('does not say again what a hint already says', () => {
    expect(findingAdvice({ code: 'misplaced-settings', hints: ['page-break'] })).toBe(
      'write *** for a rule',
    )
    expect(findingAdvice({ code: 'bad-yaml', hints: ['quote-colon'] })).not.toMatch(/quote/)
  })

  it('leaves findings whose words already say the fix', () => {
    for (const code of ['not-formatted', 'text-shrunk', 'theme-layout-unchecked', 'pptx-limit'])
      expect(findingAdvice({ code }), code).toBeUndefined()
  })
})
