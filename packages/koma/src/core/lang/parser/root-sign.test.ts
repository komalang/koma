import { describe, expect, it } from 'vitest'
import { readWritten } from '../text'
import { rootSignMaths, rootSigns } from './root-sign'

describe('LANG-011: a root sign typed outside maths', () => {
  it('is found before a number, a word or a bracket, with the maths to write', () => {
    const found = rootSigns('√2 と √(x+1) と √abc')
    expect(found.map((sign) => sign.taken)).toEqual(['2', 'x+1', 'abc'])
    expect(found.map(rootSignMaths)).toEqual(['$\\sqrt{2}$', '$\\sqrt{x+1}$', '$\\sqrt{abc}$'])
  })

  it('is left alone in maths, in code and with nothing after it', () => {
    expect(rootSigns('$√2$ と `√2` と $$√3$$ と √ だけ')).toEqual([])
  })

  it('is said once for each, in text and in a one-line element, with a fix', () => {
    const src = '+++\n√2 は無理数\n[box: 一辺 √3]\n$√5$\n'
    const findings = readWritten(src).findings.filter((f) => f.code === 'root-outside-math')
    expect(findings.map((f) => [f.line, f.level, f.detail])).toEqual([
      [2, 'warning', '2'],
      [3, 'warning', '3'],
    ])
    const fixed = findings
      .map((f) => f.fix)
      .filter((fix) => fix !== undefined)
      .reduceRight((text, fix) => text.slice(0, fix.from) + fix.insert + text.slice(fix.to), src)
    expect(fixed).toBe('+++\n$\\sqrt{2}$ は無理数\n[box: 一辺 $\\sqrt{3}$]\n$√5$\n')
  })
})
