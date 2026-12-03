import { describe, expect, it } from 'vitest'
import { readText } from '../text'
import { attr, type Node, nodes, pages, pct, px, text, textOf } from '../tree'

/** A theme layout whose body reaches down into where the references go. */
const LOW_BODY = { 'low-body': { title: [8, 25, 84, 22], main: [8, 66, 84, 26] } } as const

const page = (body: string, layouts?: typeof LOW_BODY) => {
  const source = body.startsWith('===\nlayout:')
    ? body.replace(/^===\n/, '---\n').replace('\n===\n', '\n---\n')
    : `+++

${body}`
  const { tree, findings } = readText(`${source}\n`, layouts)
  const p = pages(tree)[0] as Node
  const footnotes = nodes(p).find((k) => text(k, 'role') === 'references')
  const body0 = nodes(p).find((k) => text(k, 'role') === 'main')
  return { page: p, footnotes, body: body0, codes: findings.map((f) => [f.code, f.detail]) }
}

describe('references', () => {
  it('LANG-024: labels resolve per page; duplicates warn and undefined marks stay undiagnosed', () => {
    const source =
      '[main: One[^AM1] repeat[^AM1] missing[^missing]]\n[^AM1]: First\n[^AM1]: Duplicate\n+++\n\n[main: Two[^AM1] number[^1]]\n[^AM1]: Second page\n[^1]: Numeric\n'
    const { tree, findings } = readText(source)
    const found = pages(tree)
    expect(found).toHaveLength(2)
    const labels = found.map((p) => {
      const refs = nodes(p).find((n) => text(n, 'role') === 'references')
      return refs ? nodes(refs).map((n) => text(n, 'label')) : []
    })
    expect(labels).toEqual([
      ['AM1', 'AM1'],
      ['AM1', '1'],
    ])
    expect(findings.filter((f) => f.code === 'duplicate-footnote').map((f) => f.detail)).toEqual([
      'AM1',
    ])
    expect(findings.some((f) => f.detail === 'missing')).toBe(false)
  })
  it('LANG-024, LANG-010: a page whose only loose text is a note has no body to place', () => {
    const { body, footnotes, codes } = page(
      '===\nlayout: section\n===\n[title: Test]\n[subtitle: Claim[^a]]\n\n[^a]: A source.',
    )
    expect(codes).toEqual([])
    expect(body).toBeUndefined()
    expect(footnotes ? nodes(footnotes).map((fn) => text(fn, 'label')) : []).toEqual(['a'])
  })

  it('LANG-024, LANG-010: text written in the body of a layout with no body is still reported', () => {
    const { codes } = page(
      '===\nlayout: section\n===\n[title: Test]\n[main: Loose words.[^a]]\n\n[^a]: A source.',
    )
    expect(codes).toEqual([['slot-not-in-layout', 'section>main']])
  })

  it('LANG-024: a mark in the text and its note on a line of its own', () => {
    const { body, footnotes, codes } = page(
      '[title: T]\n[main: Fast decay.[^1]]\n\n[^1]: Measured at 20 mK.',
    )
    expect(codes).toEqual([])
    const mark = body ? nodes(nodes(body)[0] as Node).find((n) => n.head === 'fnref') : undefined
    expect(mark && text(mark, 'label')).toBe('1')
    expect(footnotes ? nodes(footnotes).map((fn) => [fn.head, text(fn, 'label')]) : []).toEqual([
      ['fn', '1'],
    ])
  })

  it('LANG-024: notes written in komas are gathered at the foot of the page, in the order written', () => {
    const { page: p, footnotes } = page(
      '[title: T]\n[box x=10% y=40% w=30%:\nA.[^a]\n\n[^a]: First.\n]\n[col:\nB.[^b]\n\n[^b]: Second.\n]\n[col: C]\n"""\n[^n]: A note to the speaker stays there.\n"""',
    )
    expect(footnotes ? nodes(footnotes).map((fn) => text(fn, 'label')) : []).toEqual(['a', 'b'])
    expect(
      footnotes && [
        attr(footnotes, 'x'),
        attr(footnotes, 'y'),
        attr(footnotes, 'w'),
        attr(footnotes, 'h'),
      ],
    ).toEqual([pct(5), pct(89.5), pct(68), pct(7.5)])
    const notes = nodes(p).find((k) => text(k, 'role') === 'notes')
    expect(notes?.src).toBeDefined()
    expect(notes?.children).toEqual([]) // Presenter Markdown is opaque to audience footnote collection.
  })

  it('LANG-024: the body the layout placed ends above the references; this layout puts its body above them already', () => {
    expect(page('[title: T]\n[main: Text.[^1]]\n\n[^1]: Note.').body?.attrs).toContainEqual([
      'h',
      pct(60.19),
    ])
    expect(page('[title: T]\n[main: Text.]').body?.attrs).toContainEqual(['h', pct(60.19)])
  })

  it('LANG-024: an explicit body inherits footnote clearance unless it writes its own geometry', () => {
    const body = '[title: T]\n[main: Text.[^1]]\n\n[^1]: Note.'
    const cover = `===\nlayout: low-body\n===\n${body}`
    expect(page(cover, LOW_BODY).body?.attrs).toContainEqual(['y', pct(66)])
    expect(page(cover, LOW_BODY).body?.attrs).toContainEqual(['h', pct(22.5)])
    const authored = cover.replace('[main:', '[main h=26%:')
    expect(page(authored, LOW_BODY).body?.attrs).toContainEqual(['h', pct(26)])
    for (const geometry of ['x=8%', 'y=66%', 'w=84%', 'h=26%']) {
      expect(
        page(cover.replace('[main:', `[main ${geometry}:`), LOW_BODY).body?.attrs,
      ).toContainEqual(['h', pct(26)])
    }
    expect(page(cover.replace('[main:', '[main h=200px:'), LOW_BODY).body?.attrs).toContainEqual([
      'h',
      px(200),
    ])
    const invalid = page(cover.replace('[main:', '[main h=bad:'), LOW_BODY)
    expect(invalid.body?.attrs).toContainEqual(['h', pct(22.5)])
    expect(invalid.codes.some(([code]) => code === 'bad-value' || code === 'bad-unit')).toBe(true)
    const duplicate = page(
      `===\nlayout: low-body\n===\n[title: T]\n[main h=10%: First]\n[main: Second.[^1]]\n\n[^1]: Note.`,
      LOW_BODY,
    )
    const bodies = nodes(duplicate.page).filter((item) => text(item, 'role') === 'main')
    expect(bodies.map((item) => attr(item, 'h'))).toEqual([pct(10), pct(22.5)])
    expect(duplicate.codes.some(([code]) => code === 'duplicate-slot')).toBe(true)
    const reversed = page(
      `===\nlayout: low-body\n===\n[title: T]\n[main: First.[^1]]\n[main h=10%: Second]\n\n[^1]: Note.`,
      LOW_BODY,
    )
    expect(
      nodes(reversed.page)
        .filter((item) => text(item, 'role') === 'main')
        .map((item) => attr(item, 'h')),
    ).toEqual([pct(22.5), pct(10)])
    expect(page(cover.replace('\n\n[^1]: Note.', ''), LOW_BODY).body?.attrs).toContainEqual([
      'h',
      pct(26),
    ])
  })

  it('LANG-024: a theme-provided body frame also leaves room for references', () => {
    const source = '+++\n---\nlayout: custom\n---\n[title: T]\n[main: Text.[^1]]\n\n[^1]: Note.\n'
    const { tree } = readText(source, { custom: { title: [5, 10, 90, 10], main: [5, 70, 90, 25] } })
    const body = nodes(pages(tree)[0] as Node).find((item) => text(item, 'role') === 'main')
    expect(body && attr(body, 'h')).toEqual(pct(18.5))
  })

  it('LANG-024: definitions in a body and nested box keep their authored order', () => {
    const source =
      '[title: T]\n[main:\nFirst.[^a]\n\n[^a]: A.\n  [box:\nSecond.[^b]\n\n[^b]: B.\n  ]\nThird.[^c]\n\n[^c]: C.\n]'
    const { footnotes } = page(source)
    expect(footnotes ? nodes(footnotes).map((fn) => text(fn, 'label')) : []).toEqual([
      'a',
      'b',
      'c',
    ])
  })

  it('LANG-024: a mark followed by punctuation in a sentence is still a mark', () => {
    const { body, footnotes } = page('[title: T]\n[main: Term[^a]: explanation.]\n\n[^a]: Note.')
    const marks = body ? nodes(nodes(body)[0] as Node).filter((n) => n.head === 'fnref') : []
    expect(marks.map((m) => text(m, 'label'))).toEqual(['a'])
    expect(footnotes ? nodes(footnotes).map((fn) => text(fn, 'label')) : []).toEqual(['a'])
  })

  it("LANG-024: the same label on two pages is each page's own note", () => {
    const { tree, findings } = readText(
      '+++\n\n[main: A.[^1]]\n\n[^1]: First page.\n\n+++\n\n[main: B.[^1]]\n\n[^1]: Second page.\n',
    )
    expect(findings).toEqual([])
    const notes = pages(tree).map((p) =>
      nodes(p)
        .filter((k) => text(k, 'role') === 'references')
        .flatMap((k) => nodes(k).map((fn) => textOf(fn))),
    )
    expect(notes).toEqual([['First page.'], ['Second page.']])
  })

  it('LANG-024: a mark with no note stays a mark as written; a note written twice is said', () => {
    expect(page('[title: T]\n[main: No note.[^x]]').footnotes).toBeUndefined()
    expect(page('[title: T]\n[main: A.[^1]]\n\n[^1]: One.\n\n[^1]: Again.').codes).toEqual([
      ['duplicate-footnote', '1'],
    ])
  })
})
