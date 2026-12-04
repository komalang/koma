import { describe, expect, it } from 'vitest'
import { compileFormula, parseFormula, problemText, readDefinitions } from './formula'

const value = (source: string, t = 0, definitions = {}) => {
  const compiled = compileFormula(source, definitions)
  if (!('fn' in compiled)) throw Error(problemText(compiled.problem))
  return compiled.fn(t)
}
const problem = (source: string, definitions = {}) => {
  const compiled = compileFormula(source, definitions)
  return 'problem' in compiled ? problemText(compiled.problem) : undefined
}

describe('LANG-031: the formula language', () => {
  it('reads numbers, constants and t', () => {
    expect(value('2')).toBe(2)
    expect(value('0.5')).toBe(0.5)
    expect(value('.5')).toBe(0.5)
    expect(value('1e-3')).toBe(0.001)
    expect(value('2.5E2')).toBe(250)
    expect(value('pi')).toBe(Math.PI)
    expect(value('e')).toBe(Math.E)
    expect(value('t', 0.25)).toBe(0.25)
  })

  it('binds * and / before + and -, left to right', () => {
    expect(value('1 + 2 * 3')).toBe(7)
    expect(value('(1 + 2) * 3')).toBe(9)
    expect(value('8 / 4 / 2')).toBe(1)
    expect(value('10 - 4 - 3')).toBe(3)
  })

  it('groups ^ from the right, tighter than unary minus', () => {
    expect(value('2^3^2')).toBe(512)
    expect(value('-2^2')).toBe(-4)
    expect(value('(-2)^2')).toBe(4)
    expect(value('2^-1')).toBe(0.5)
    expect(value('2*3^2')).toBe(18)
    expect(value('--3')).toBe(3)
    expect(value('-t', 0.5)).toBe(-0.5)
  })

  it('calls the built-in functions', () => {
    expect(value('sin(pi/2)')).toBeCloseTo(1, 12)
    expect(value('atan2(1, 1)')).toBeCloseTo(Math.PI / 4, 12)
    expect(value('min(3, 1, 2)')).toBe(1)
    expect(value('max(3, 1)')).toBe(3)
    expect(value('mod(-1, 3)')).toBe(2)
    expect(value('mod(5, 3)')).toBe(2)
    expect(value('sinc(0)')).toBe(1)
    expect(value('sinc(pi)')).toBeCloseTo(0, 12)
    expect(value('step(0)')).toBe(1)
    expect(value('step(-0.1)')).toBe(0)
    expect(value('sign(-3)')).toBe(-1)
    expect(value('round(2.5)')).toBe(3)
    expect(value('log(e)')).toBe(1)
    expect(value('log10(1000)')).toBeCloseTo(3, 12)
  })

  it('computes erf, erfc and gamma to about 1e-7', () => {
    const erf: [number, number][] = [
      [0, 0],
      [0.1, 0.1124629160182849],
      [0.5, 0.5204998778130465],
      [1, 0.8427007929497149],
      [2, 0.9953222650189527],
      [-1.5, -0.9661051464753108],
    ]
    for (const [x, y] of erf) expect(Math.abs(value(`erf(${x})`) - y)).toBeLessThan(2e-7)
    expect(Math.abs(value('erfc(3)') / 2.209049699858544e-5 - 1)).toBeLessThan(2e-7)
    expect(Math.abs(value('erfc(-1)') - 1.8427007929497148)).toBeLessThan(2e-7)
    expect(value('gamma(5)')).toBeCloseTo(24, 9)
    expect(value('gamma(0.5)')).toBeCloseTo(Math.sqrt(Math.PI), 12)
    expect(value('gamma(-0.5)')).toBeCloseTo(-2 * Math.sqrt(Math.PI), 10)
    expect(value('gamma(0)')).toBeNaN()
    expect(value('gamma(-2)')).toBeNaN()
  })

  it('names what it cannot read', () => {
    expect(problem('foo(t)')).toBe('unknown name foo')
    expect(problem('x + 1')).toBe('unknown name x')
    expect(problem('sin(1, 2)')).toBe('wrong number of arguments to sin')
    expect(problem('min(1)')).toBe('wrong number of arguments to min')
    expect(problem('2 +')).toBeDefined()
    expect(problem('(1')).toBe('missing )')
    expect(problem('2 3')).toBe('unexpected 3')
    expect(problem('2t')).toBe('unexpected t')
    expect(problem('1 $ 2')).toBe('unexpected $')
    expect(problem('')).toBe('empty')
    expect('problem' in parseFormula('sin()')).toBe(false)
  })
})

describe('LANG-031: functions a deck defines', () => {
  it('reads definitions that call others, with one or more parameters', () => {
    const { definitions, problems } = readDefinitions({
      'rc(t)': '0.5*(1-cos(2*pi*t))',
      'drive(t)': 'rc(t)*sin(2*pi*6*t)',
      'gauss(x, mu, s)': 'exp(-((x-mu)/s)^2/2)',
    })
    expect(problems).toEqual([])
    expect(value('drive(t)', 0.5, definitions)).toBeCloseTo(
      0.5 * (1 - Math.cos(Math.PI)) * Math.sin(6 * Math.PI),
      12,
    )
    expect(value('gauss(t, 0.5, 0.1)', 0.5, definitions)).toBe(1)
    expect(problem('gauss(t)', definitions)).toBe('wrong number of arguments to gauss')
  })

  it('leaves out what calls itself, directly or through another', () => {
    const { definitions, problems } = readDefinitions({
      'a(t)': 'a(t) + 1',
      'b(t)': 'c(t)',
      'c(t)': 'b(t)',
      'd(t)': 'b(t) * 2',
      'ok(t)': 't',
    })
    expect(Object.keys(definitions)).toEqual(['ok'])
    expect(problems.map((p) => [p.head, problemText(p.problem)])).toEqual([
      ['a(t)', 'a calls itself'],
      ['b(t)', 'b calls itself'],
      ['c(t)', 'c calls itself'],
      ['d(t)', 'unknown name b'],
    ])
  })

  it('takes no unknown name, no free t, no built-in name and no unreadable head', () => {
    const { definitions, problems } = readDefinitions({
      'f(x)': 'x + t',
      'sin(x)': 'x',
      'g()': '1',
      '1h(x)': 'x',
      'k(x)': 'x +',
      'p(pi)': '1',
    })
    expect(definitions).toEqual({})
    expect(problems.map((p) => p.head)).toEqual(['sin(x)', 'g()', '1h(x)', 'k(x)', 'p(pi)', 'f(x)'])
  })
})
