import { describe, expect, it } from 'vitest'
import { printNode } from '../lang/core'
import type { Child } from '../lang/tree'
import { readMarkdownContent } from './read'

/** One line of inline Markdown lowered as notes read it; as text when it is not a paragraph. */
function lowerLine(value: string): Child[] {
  const [block] = readMarkdownContent(value)
  return block?.head === 'p' ? block.children : value ? [value] : []
}

/** A line lowered and printed in the core's written form, one child after another. */
const lowered = (line: string) =>
  lowerLine(line)
    .map((c: Child) => printNode(c))
    .join(' ')

describe('lowering inline Markdown', () => {
  it('LANG-013: marks become em, strong, s and code', () => {
    expect(lowered('a *b* **c** ~~d~~ `e`')).toBe(
      '"a " [em "b"] " " [strong "c"] " " [s "d"] " " [code "e"]',
    )
  })
  it('LANG-013: code loses one space on each side, as CommonMark reads it', () => {
    expect(lowered('`` `a` ``')).toBe('[code "`a`"]')
  })
  it('LANG-013: nested marks nest', () => {
    expect(lowered('**a *b***')).toBe('[strong "a " [em "b"]]')
  })
  it('LANG-013: a soft line break stays in the text as written', () => {
    expect(lowerLine('one\ntwo')).toEqual(['one\ntwo'])
  })
  it('LANG-013: a hard line break is br', () => {
    expect(lowered('one\\\ntwo')).toBe('"one" [br] "two"')
  })
  it('LANG-013: escapes are text, entities are raw', () => {
    expect(lowered('\\*a\\* &amp; b')).toBe('"*a* " [raw format=entity "&amp;"] " b"')
  })
  it('LANG-013: links keep their address and title; unsafe ones are left to drawing', () => {
    expect(lowered('[a *b*](https://example.org "T")')).toBe(
      '[link href="https://example.org" title="T" "a " [em "b"]]',
    )
    expect(lowered('[a](javascript:x)')).toBe('[link href="javascript:x" "a"]')
  })
  it('LANG-013: a reference with no definition is text', () => {
    expect(lowered('see [1] and [*a*][b].')).toBe('"see [1] and [" [em "a"] "][b]."')
  })
  it('LANG-013: autolinks and bare URLs are links to themselves', () => {
    expect(lowered('<https://example.org/a_b> and https://example.com')).toBe(
      '[link href="https://example.org/a_b" "https://example.org/a_b"] " and " [link href="https://example.com" "https://example.com"]',
    )
  })
  it('LANG-013: images keep their address, text as written and attributes', () => {
    expect(lowered('![a b](p.png){width=40% height=320 .round .big #pic}')).toBe(
      '[img src="p.png" alt="a b" width=40% height=320 class="round big" id="pic"]',
    )
    expect(lowered('![a](p.png){width=1.50}')).toBe('[img src="p.png" alt="a" width=1.50]')
  })
  it('LANG-013: braces an image cannot read stay text', () => {
    expect(lowered('![a](p.png){color=red}')).toBe('[img src="p.png" alt="a"] "{color=red}"')
  })
  it('LANG-013: an image description with marks is kept read as well', () => {
    expect(lowered('![a *b*](p.png)')).toBe('[img src="p.png" alt="a *b*" "a " [em "b"]]')
    expect(lowered('![a]')).toBe('[img alt="a"]')
  })
  it('LANG-013: inline math keeps its TeX and where it is written', () => {
    const [, math] = lowerLine('a $x^2$ b')
    expect(printNode(math ?? '')).toBe('[math "x^2"]')
    expect(typeof math !== 'string' && math?.at).toEqual({
      from: 2,
      to: 7,
      body: { from: 3, to: 6 },
    })
    expect(lowered('$5 and $10')).toBe('"$5 and $10"')
  })
  it('LANG-013: raw inline HTML is raw html', () => {
    expect(lowered('a <b class="x">c</b>')).toBe(
      '"a " [raw format=html "<b class=\\"x\\">"] "c" [raw format=html "</b>"]',
    )
  })
  it('LANG-013: footnote marks are fnref, whether or not the note exists', () => {
    expect(lowered('a[^1] b')).toBe('"a" [fnref label="1"] " b"')
  })
  it('LANG-013: each node knows where it is written', () => {
    const [, em] = lowerLine('a *b*')
    expect(typeof em !== 'string' && em?.at).toEqual({ from: 2, to: 5 })
  })
  it('LANG-013: a value that is not a paragraph is its text', () => {
    expect(lowered('# a')).toBe('"# a"')
    expect(lowerLine('')).toEqual([])
  })
})
