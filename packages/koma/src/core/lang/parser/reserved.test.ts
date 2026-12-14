import { describe, expect, it } from 'vitest'
import { readText } from '../text'

const codes = (source: string) => readText(source).findings.map((f) => [f.code, f.level])

describe('written forms reserved for later versions', () => {
  it('LANG-002: the deck key koma is reserved and sets nothing', () => {
    expect(codes('===\nkoma: 1\ntitle: Talk\n===\n\n[title: A]\n')).toEqual([
      ['reserved-setting', 'warning'],
    ])
    expect(codes('+++\n---\nkoma: 1\n---\n[title: A]\n')).toContainEqual([
      'reserved-setting',
      'warning',
    ])
  })

  it('LANG-002: a root ::: name block is kept, said and isolated to its closing :::', () => {
    const source = '::: tex\n\\newcommand{\\R}{\\mathbb{R}}\n:::\n\n[title: A]\n'
    const read = readText(source)
    expect(read.findings.map((f) => [f.code, f.level])).toEqual([
      ['unsupported-declaration', 'error'],
    ])
    expect(read.findings[0]?.range).toEqual({ from: 0, to: source.indexOf(':::\n\n') + 3 })
    // The closer does not open document CSS, and the page after it reads as written.
    expect(read.tree.attrs.some(([key]) => key === 'css')).toBe(false)
    expect(JSON.stringify(read.tree)).toContain('"title"')
  })

  it('LANG-011: [@key] is reserved and old braces stay literal', () => {
    const read = readText(
      '[main: As shown [@smith2020], a {strong.accent: word} and {.tag style=x: one} matter.]\n',
    )
    expect(read.findings.map((f) => [f.code, f.detail])).toEqual([
      ['citation-unsupported', '[@smith2020]'],
    ])
    expect(JSON.stringify(read.tree)).toContain('[@smith2020]')
    expect(JSON.stringify(read.tree)).toContain('{strong.accent: word}')
  })

  it('LANG-011: a span with no text stays written text and says how to write a blank', () => {
    const source =
      '[main: 1. Ans [ ]{.blank} and []{.blank style="color: red"} and [\u3000]{.blank}]\n'
    const read = readText(source)
    const found = read.findings.filter((f) => f.code === 'empty-span')
    expect(found.map((f) => [f.level, f.range && source.slice(f.range.from, f.range.to)])).toEqual([
      ['warning', '[ ]{.blank}'],
      ['warning', '[]{.blank style="color: red"}'],
      ['warning', '[\u3000]{.blank}'],
    ])
    expect(JSON.stringify(read.tree)).toContain('Ans [ ]{.blank} and []{.blank')
    expect(JSON.stringify(read.tree)).not.toContain('"span"')
    // The advised forms are spans and say nothing.
    expect(codes('[main: Ans [answer]{.blank} and [\\_\\_\\_\\_]{.blank}]\n')).toEqual([])
  })

  it('LANG-011: other forms starting with empty brackets are not empty spans', () => {
    const quiet = [
      '[main:\n  - [ ] buy milk\n  - [x] done\n]\n',
      '[main: a [ ](https://example.invalid) and []() link]\n',
      '[main: a [ ][ref] reference]\n\n[ref]: https://example.invalid\n',
      '[main: escaped \\[ ]{.blank} and [ \\]{.blank} and [ ]\\{.blank}]\n',
      '[main: code `[ ]{.blank}` and math $[ ]{b}$]\n',
      '[main: other [ ]{#id} and [ ] {.blank} braces]\n',
      '[box: ]\n[main: [ ]]\n',
    ]
    for (const source of quiet)
      expect(readText(source).findings.filter((f) => f.code === 'empty-span')).toEqual([])
  })

  it('LANG-011: supported bracketed attributes have no findings', () => {
    expect(codes('[main: a [word]{.accent} matters]\n')).toEqual([])
  })

  it('LANG-011: code and math keep those characters quietly', () => {
    expect(codes('[main: `[@key]` and `{strong.x: y}` and $[a]{b}$ and $\\{a.b: c\\}$]\n')).toEqual(
      [],
    )
  })

  it('LANG-005: a known name without its colon is said where it is written', () => {
    const source = '+++\n\n[title Koma]\n'
    const finding = readText(source).findings.find((f) => f.code === 'missing-colon')
    expect(finding && source.slice(finding.range?.from, finding.range?.to)).toBe('[title Koma]')
    // Its one fix adds the colon after the tag and keeps the content as written.
    const fix = finding?.fix
    const fixed = fix ? source.slice(0, fix.from) + fix.insert + source.slice(fix.to) : source
    expect(fixed).toBe('+++\n\n[title: Koma]\n')
    expect(readText(fixed).findings).toEqual([])
    const spaced = '+++\n\n  [box .tint x=1%   Kept  text]\n'
    const again = readText(`[main:\n${spaced.slice(5)}]\n`).findings.find(
      (f) => f.code === 'missing-colon',
    )?.fix
    expect(again?.insert).toBe(': ')
  })
})
