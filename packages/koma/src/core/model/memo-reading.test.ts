import { describe, expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../lang/format'
import { parseWithDiagnostics } from '../lang/parser'
import { scanLines } from '../lang/parser/lines'
import { memoBody, memoText } from '../lang/parser/memo-lines'
import { readText } from '../lang/text'
import { tokenize } from '../lang/tokens'
import { buildDeck } from './deck'

const codes = (source: string) => readText(source).findings.map((finding) => finding.code)
const memos = (source: string, page = 0) => buildDeck(source).slides[page]?.content.memos ?? []

describe('LANG-048 memos', () => {
  it('reads a :::-block with attributes on a page as a memo, kept out of the content', () => {
    const source =
      '[title: Results]\n\n::: x=64% y=18% w=28%\nCheck the axis label\nand the units\n:::\n\nBody text\n'
    const deck = buildDeck(source)
    const slide = deck.slides[0]
    expect(slide?.content.memos).toMatchObject([
      {
        x: 1228.8,
        y: 194.4,
        w: 537.6,
        collapsed: false,
        closed: true,
        text: 'Check the axis label\nand the units',
        written: { x: { n: 64, unit: '%' }, y: { n: 18, unit: '%' }, w: { n: 28, unit: '%' } },
      },
    ])
    // The page reads as it would without the memo: its title and its text, nothing else.
    const without = buildDeck('[title: Results]\n\nBody text\n').slides[0]
    expect(slide?.content.boxes.map((box) => box.koma?.tag)).toEqual(
      without?.content.boxes.map((box) => box.koma?.tag),
    )
    expect(JSON.stringify(slide?.content.root.children)).not.toContain('axis label')
    expect(codes(source)).toEqual(codes('[title: Results]\n\nBody text\n'))
  })

  it('takes places off the page, in px or %, height and collapsed, and says what it cannot read', () => {
    expect(memos('::: x=-120px y=105% h=200px collapsed=true\nOff the page\n:::\n')).toMatchObject([
      { x: -120, y: 1134, h: 200, collapsed: true },
    ])
    const source = '::: x=10 y=3em w=0% colour=yellow collapsed=maybe\nText\n:::\n'
    const read = readText(source)
    expect(read.findings.map(({ code, level }) => `${level} ${code}`)).toEqual([
      'warning bad-value',
      'warning bad-value',
      'warning bad-value',
      'warning unknown-memo-attribute',
      'warning bad-value',
    ])
    expect(memos(source)).toMatchObject([{ x: 0, y: 0, collapsed: false, text: 'Text' }])
  })

  it('keeps a bare ::: and ::: name as they were, in the preamble and on a page', () => {
    for (const source of [
      ':::\npage { color: red; }\n:::\n[title: A]\n',
      '[title: A]\n:::\n.x {}\n:::\n',
      '::: theme\n:::\n[title: A]\n',
      '[title: A]\n::: x=1% name\n:::\n',
    ]) {
      expect(codes(source)).toEqual([
        source.includes('::: ') ? 'unsupported-declaration' : 'misplaced-scoped-block',
      ])
      expect(memos(source)).toEqual([])
    }
  })

  it('stops an unclosed memo at the next page and says so', () => {
    const source = '[title: A]\n::: x=1% y=1%\nNot closed\n+++\n[title: B]\n'
    expect(codes(source)).toEqual(['unclosed-memo'])
    const deck = buildDeck(source)
    expect(deck.slides).toHaveLength(2)
    expect(deck.slides[0]?.content.memos).toMatchObject([{ closed: false, text: 'Not closed' }])
    expect(deck.slides[1]?.content.boxes).toHaveLength(1)
  })

  it('keeps what is inside a memo out of the page: brackets, notes marks and settings', () => {
    const source = '::: x=1% y=1%\n[title: Not a title]\n"""\n---\n:::\n[title: Real]\n'
    const slide = buildDeck(source).slides[0]
    expect(slide?.content.boxes.map((box) => box.koma?.tag)).toEqual(['title'])
    expect(slide?.content.notes).toEqual([])
    expect(memos(source)[0]?.text).toBe('[title: Not a title]\n"""\n---')
  })

  it('builds a memo node in the Koma AST with its attribute tokens and source lines', () => {
    const source = '﻿::: x=5% y="10%"\r\nText\r\n:::\r\n[title: A]\r\n'
    const { tree, diagnostics } = parseWithDiagnostics(source)
    expect(diagnostics).toEqual([])
    const page = tree.children[0]
    if (page?.type !== 'page') throw Error('no page')
    const memo = page.children[0]
    if (memo?.type !== 'memo') throw Error('no memo')
    expect(memo.closed).toBe(true)
    expect(memo.attributes.map((token) => [token.value, token.position.start.offset])).toEqual([
      ['x=5%', 5],
      ['y="10%"', 10],
    ])
    expect(memo.children.map((line) => line.kind)).toEqual(['memo', 'memo', 'memo'])
    expect(source.slice(memo.body.start.offset, memo.body.end.offset)).toBe('Text')
    expect(JSON.parse(JSON.stringify(tree))).toEqual(tree)
    expect(scanLines(source).lines.map((line) => line.kind)).toEqual([
      'memo',
      'memo',
      'memo',
      'one',
      'text',
    ])
  })

  it('colours the marks, the attributes and the text, never the text as Markdown (LANG-018)', () => {
    const source = '::: x=5% y=10%\n**Not bold**\n:::\n'
    const tagged = tokenize(source).map((t) => `${t.tag} ${source.slice(t.from, t.to)}`)
    expect(tagged).toEqual([
      'memo-rule :::',
      'attr-name x',
      'separator =',
      'attr-number 5%',
      'attr-name y',
      'separator =',
      'attr-number 10%',
      'memo **Not bold**',
      'memo-rule :::',
    ])
  })

  it('tidies the space around a memo and nothing inside it (LANG-019)', () => {
    const source = '[title: A]\n::: x=5%   y=10%\n  indented  text \n:::\n[box: B]\n'
    const tidied = applyChanges(source, formatKoma(source).changes)
    expect(tidied).toBe('[title: A]\n\n::: x=5%   y=10%\n  indented  text \n:::\n\n[box: B]\n')
    expect(formatKoma(tidied).changes).toEqual([])
    const unclosed = '[title: A]\n::: x=5%\nText\n'
    expect(formatKoma(unclosed).skipped.map((finding) => finding.code)).toContain('unclosed-memo')
  })

  it('round-trips a memo’s text with the lines that would end it', () => {
    for (const text of ['', 'one', ':::', '+++ next', '\\:::', 'a\n\\\\+++\n:::  ']) {
      expect(memoText(memoBody(text))).toBe(text)
      const source = `::: x=1% y=1%\n${memoBody(text)}${text === '' ? '' : '\n'}:::\n`
      expect(memos(source)[0]?.text).toBe(text)
    }
  })
})
