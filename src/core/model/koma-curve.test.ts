import { describe, expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../lang/format'
import { orderTagWords } from '../lang/parser/attribute-order'
import { compileFormula } from '../lang/semantics/charts/formula'
import {
  MAX_SAMPLES,
  readDomain,
  readRange,
  sampleCurve,
} from '../lang/semantics/charts/koma-curve'
import { readKomaTheme } from '../lang/semantics/pages/koma-theme'
import { readText } from '../lang/text'
import { buildDeck } from './deck'

const DECK = `===
functions:
  rc(t): 0.5*(1-cos(2*pi*t))
  drive(t): rc(t)*sin(2*pi*6*t)
===
`

const curveOf = (source: string, options = {}) => {
  const deck = buildDeck(source, undefined, options)
  const box = deck.slides[0]?.content.boxes.find((b) => b.koma?.tag === 'curve')
  return { deck, box }
}
const badValues = (source: string, layouts?: Parameters<typeof readText>[1]) =>
  readText(source, layouts)
    .findings.filter((f) => f.code === 'bad-value')
    .map((f) => f.detail)

describe('LANG-031: a curve drawn from a formula', () => {
  it('samples the formula across its box, the range from its bottom to its top', () => {
    const { box } = curveOf('[curve f="2*t - 1" x=0px y=0px w=100px h=50px:]\n')
    const runs = box?.curve?.runs ?? []
    expect(runs).toHaveLength(1)
    const run = runs[0] ?? []
    expect(run).toHaveLength(101)
    // t = 0 is −1, the bottom; t = 1 is 1, the top.
    expect(run[0]).toEqual([0, 50])
    expect(run.at(-1)).toEqual([100, 0])
    expect(run[50]).toEqual([50, 25])
  })

  it('uses an explicit input or x and t across the horizontal domain', () => {
    const frame = 'range="-2 2" x=0px y=0px w=100px h=50px'
    const legacy = curveOf(`[curve f="4*t-2" ${frame}:]\n`).box?.curve?.runs
    for (const f of ['z -> z', 'x', 't', '(x+t)/2']) {
      const drawn = curveOf(`[curve f="${f}" domain="-2 2" ${frame}:]\n`).box?.curve
      expect(drawn?.domain).toEqual([-2, 2])
      expect(drawn?.runs[0]).toHaveLength(101)
      for (const [index, point] of (drawn?.runs[0] ?? []).entries()) {
        expect(point[0]).toBeCloseTo(legacy?.[0]?.[index]?.[0] ?? NaN, 8)
        expect(point[1]).toBeCloseTo(legacy?.[0]?.[index]?.[1] ?? NaN, 8)
      }
    }
    expect(badValues('[curve f="z -> x" domain="-2 2":]\n')).toEqual(['curve f: unknown name x'])
    expect(badValues('[curve f="z -> t" domain="-2 2":]\n')).toEqual(['curve f: unknown name t'])
    expect(readDomain('-(pi / 2) (sqrt(4) + pi)')).toEqual([-Math.PI / 2, 2 + Math.PI])
  })

  it('reports invalid horizontal domains and retains their source', () => {
    for (const written of ['0', '0 0', 'x 1', '1/0 1', '1e309 0', '(1 2', '0 1 2']) {
      const text = `[curve f="x" domain="${written}":]\n`
      expect(badValues(text)).toEqual(['curve domain'])
      const { deck, box } = curveOf(text)
      expect(deck.slides[0]?.content.text).toContain(written)
      expect(box?.curve).toBeUndefined()
    }
    expect(readDomain('pi -pi')).toEqual([Math.PI, -Math.PI])
  })

  it('places values by range="0 1", fixed rather than fitted', () => {
    const { box } = curveOf('[curve f="0.5" range="0 1" x=0px y=0px w=10px h=40px:]\n')
    expect(box?.curve?.range).toEqual([0, 1])
    expect(box?.curve?.runs[0]?.every(([, y]) => y === 20)).toBe(true)
    const { box: small } = curveOf('[curve f="0.1*sin(2*pi*t)" x=0px y=0px w=10px h=40px:]\n')
    const ys = small?.curve?.runs[0]?.map(([, y]) => y) ?? []
    expect(Math.min(...ys)).toBeGreaterThan(17)
    expect(Math.max(...ys)).toBeLessThan(23)
  })

  it('calls the deck’s functions, which may call each other', () => {
    const { box, deck } = curveOf(`${DECK}[curve f="drive(t)" x=0px y=0px w=200px h=100px:]\n`)
    expect(deck.findings.filter((f) => f.code === 'bad-value')).toEqual([])
    expect(box?.curve?.program).toEqual({
      f: 'drive(t)',
      d: { 'drive(t)': 'rc(t)*sin(2*pi*6*t)', 'rc(t)': '0.5*(1-cos(2*pi*t))' },
    })
    expect(box?.curve?.runs[0]?.[100]?.[1]).toBeCloseTo(50, 6)
  })

  it('calls the theme’s functions; the deck’s own win by name', () => {
    const theme = readKomaTheme(
      '===\nsize: 1920x1080\nfunctions:\n  bump(t): 1\n  low(t): -1\n===\n+++\n---\nlayout: content\n---\n[main x=0 y=0 w=100% h=100%: x]\n',
    )
    expect(theme.problems).toEqual([])
    const source =
      '===\nfunctions:\n  bump(t): 0\n===\n[curve f="bump(t) + low(t)" x=0px y=0px w=10px h=20px:]\n'
    const { box, deck } = curveOf(source, { komaLayouts: theme.komaLayouts })
    expect(deck.findings.filter((f) => f.code === 'bad-value')).toEqual([])
    expect(box?.curve?.runs[0]?.[0]).toEqual([0, 20])
    expect(badValues(source)).toEqual(['curve f: unknown name low'])
  })

  it('says a formula it cannot read or a name it does not know, and draws nothing', () => {
    expect(badValues('[curve f="foo(t)" w=10px h=10px:]\n')).toEqual(['curve f: unknown name foo'])
    expect(badValues('[curve f="sin(" w=10px h=10px:]\n')).toEqual(['curve f: missing a value'])
    expect(badValues('[curve w=10px h=10px:]\n')).toEqual(['curve f'])
    const { box } = curveOf('[curve f="foo(t)" w=10px h=10px:]\n')
    expect(box?.curve).toBeUndefined()
  })

  it('says a range or arrow it cannot read', () => {
    expect(badValues('[curve f="t" range="1" w=10px h=10px:]\n')).toEqual(['curve range'])
    expect(badValues('[curve f="t" range="1 1" w=10px h=10px:]\n')).toEqual(['curve range'])
    expect(badValues('[curve f="t" range="0 x" w=10px h=10px:]\n')).toEqual(['curve range'])
    expect(badValues('[curve f="t" arrow=up w=10px h=10px:]\n')).toEqual(['curve arrow'])
    expect(readRange('-2 0.5')).toEqual([-2, 0.5])
    expect(readRange('1 0')).toEqual([1, 0])
  })

  it('says a function that calls itself where functions: is written', () => {
    const source =
      '===\nfunctions:\n  f(t): g(t)\n  g(t): f(t)\n===\n[curve f="f(t)" w=10px h=10px:]\n'
    const findings = readText(source).findings.filter((f) => f.code === 'bad-value')
    expect(findings.map((f) => [f.line, f.detail])).toEqual([
      [2, 'functions: f(t): f calls itself'],
      [2, 'functions: g(t): g calls itself'],
      [6, 'curve f: unknown name f'],
    ])
    expect(badValues('===\nfunctions: 3\n===\n')).toEqual(['functions'])
  })

  it('breaks the curve where the formula has no finite value', () => {
    const fn = compileFormula('sqrt(t - 0.5)')
    if (!('fn' in fn)) throw Error('formula')
    const runs = sampleCurve(fn.fn, 100, 10, [-1, 1])
    expect(runs).toHaveLength(1)
    expect(runs[0]?.[0]?.[0]).toBe(50)
    const log = compileFormula('1/(t - 0.5)')
    if (!('fn' in log)) throw Error('formula')
    expect(sampleCurve(log.fn, 100, 10, [-1, 1])).toHaveLength(2)
  })

  it('takes about a point a pixel across, at most MAX_SAMPLES', () => {
    const fn = (t: number) => t
    expect(sampleCurve(fn, 0, 10, [-1, 1])[0]).toHaveLength(2)
    expect(sampleCurve(fn, 640, 10, [-1, 1])[0]).toHaveLength(641)
    expect(sampleCurve(fn, 100_000, 10, [-1, 1])[0]).toHaveLength(MAX_SAMPLES)
  })

  it('is a quarter as tall as it is wide without h', () => {
    const { box } = curveOf('[curve f="t" x=0px y=0px w=400px:]\n')
    expect(box?.layout.h).toBe(100)
  })
})

describe('LANG-031: the area under a curve', () => {
  const GAUSSIANS = `===
functions:
  g(x, m): exp(-((x - m) / 8)^2)
===

[curve x=10% y=40% w=40% h=12% domain=(0, 100) range=(0, 1) f="g(x, 35)" fill="rgba(37,99,235,0.18)":]
[curve x=10% y=40% w=40% h=12% domain=(0, 100) range=(0, 1) f="g(x, 55)" fill="rgba(37,99,235,0.18)":]
[curve x=10% y=40% w=40% h=12% domain=(0, 100) range=(0, 1) f="min(g(x, 35), g(x, 55))" fill="rgba(220,38,38,0.32)" stroke=none:]
`

  it('reads fill, fill-opacity and stroke=none, and says nothing of valid use', () => {
    expect(readText(GAUSSIANS).findings).toEqual([])
    const boxes = buildDeck(GAUSSIANS).slides[0]?.content.boxes ?? []
    expect(boxes.map((b) => b.curve?.fill)).toEqual([
      { color: 'rgba(37,99,235,0.18)', baseline: 0 },
      { color: 'rgba(37,99,235,0.18)', baseline: 0 },
      { color: 'rgba(220,38,38,0.32)', baseline: 0 },
    ])
    expect(boxes.map((b) => b.curve?.stroke)).toEqual([undefined, undefined, false])
    const { box } = curveOf(
      '[curve f="t" x=0px y=0px w=100px h=50px fill=primary fill-opacity=0.4:]\n',
    )
    expect(box?.curve?.fill).toEqual({
      color: 'var(--koma-primary)',
      opacity: 0.4,
      baseline: 0,
    })
    for (const color of ['#2563eb33', 'teal', 'hsl(200 50% 50% / 0.3)', 'secondary'])
      expect(badValues(`[curve f="t" fill="${color}":]\n`)).toEqual([])
  })

  it('closes the fill at 0 inside the range, else at the bottom of the range', () => {
    expect(
      curveOf('[curve f="t" x=0px y=0px w=100px h=50px range=(-1, 1) fill=teal:]\n').box?.curve
        ?.fill?.baseline,
    ).toBe(0)
    expect(
      curveOf('[curve f="t" x=0px y=0px w=100px h=50px range=(2, 5) fill=teal:]\n').box?.curve?.fill
        ?.baseline,
    ).toBe(2)
    expect(
      curveOf('[curve f="t" x=0px y=0px w=100px h=50px range=(-5, -2) fill=teal:]\n').box?.curve
        ?.fill?.baseline,
    ).toBe(-5)
  })

  it('closes the fill at an explicit constant baseline', () => {
    const { box } = curveOf(
      '[curve f="t" x=0px y=0px w=100px h=50px range=(0, 1) baseline="1/2" fill=teal:]\n',
    )
    expect(box?.curve?.fill?.baseline).toBe(0.5)
    expect(
      curveOf('[curve f="t" x=0px y=0px w=100px h=50px baseline=-0.25 fill=teal:]\n').box?.curve
        ?.fill?.baseline,
    ).toBe(-0.25)
  })

  it('says a baseline that is not a finite constant, and draws the curve without its fill', () => {
    for (const written of ['"x"', '"1/0"', '"sqrt(-1)"', '"("']) {
      const source = `[curve f="t" baseline=${written} fill=teal:]\n`
      expect(badValues(source)).toEqual(['curve baseline'])
      const { box } = curveOf(source.replace('f="t"', 'f="t" x=0px y=0px w=100px h=50px'))
      expect(box?.curve?.runs[0]).toHaveLength(101)
      expect(box?.curve?.fill).toBeUndefined()
    }
  })

  it('says a fill, fill-opacity or stroke it cannot read, and still draws the curve', () => {
    expect(badValues('[curve f="t" fill="notacolour":]\n')).toEqual(['curve fill'])
    expect(badValues('[curve f="t" fill=inherit:]\n')).toEqual(['curve fill'])
    expect(badValues('[curve f="t" fill=teal fill-opacity=2:]\n')).toEqual(['curve fill-opacity'])
    expect(badValues('[curve f="t" stroke=red:]\n')).toEqual(['curve stroke'])
    const { box } = curveOf('[curve f="t" x=0px y=0px w=100px h=50px fill=teal fill-opacity=2:]\n')
    expect(box?.curve?.fill).toBeUndefined()
    expect(box?.curve?.runs.length).toBe(1)
  })

  it('keeps fill, fill-opacity, stroke and baseline as a curve’s own, not looks', () => {
    const codes = readText(
      '[curve f="t" fill=teal fill-opacity=0.5 baseline=0 stroke=none:]\n',
    ).findings.map((f) => f.code)
    expect(codes).toEqual([])
    // On a box, a fill is a look as before.
    expect(readText('[box fill=teal: Hi]\n').findings.map((f) => f.code)).toContain(
      'presentation-attribute',
    )
    expect(readText('[box fill-opacity=0.5: Hi]\n').findings.map((f) => f.code)).toContain(
      'presentation-attribute',
    )
  })

  it('formats a filled curve keeping every word, fill after range', () => {
    const formatted = applyChanges(GAUSSIANS, formatKoma(GAUSSIANS).changes)
    expect(formatted).toContain('fill="rgba(220,38,38,0.32)" stroke=none')
    expect(formatKoma(formatted).changes).toEqual([])
    expect(
      orderTagWords(['curve', 'stroke=none', 'fill=teal', 'baseline=0', 'range=(0, 1)', 'x=0']),
    ).toEqual(['curve', 'x=0', 'range=(0, 1)', 'baseline=0', 'fill=teal', 'stroke=none'])
  })
})
