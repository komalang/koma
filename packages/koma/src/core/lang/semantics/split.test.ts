import { describe, expect, it } from 'vitest'
import { readText } from '../text'
import { attr, type Node, nodes, pages, text, walk } from '../tree'
import { calcGap } from './split'

const read = (body: string) => {
  const { tree, findings } = readText(`+++

${body}\n`)
  const page = pages(tree)[0] as Node
  // An explicit body, or the page's own flow for what is written under the page (LANG-008).
  const body0 = nodes(page).find((k) => ['main', 'flow'].includes(text(k, 'role') ?? ''))
  return { page, body: body0, codes: findings.map((f) => [f.code, f.detail]) }
}
/** What a koma holds, as heads: `split:x(col,col)` for a split, the name for a koma, else the head. */
const shape = (n: Node | undefined): string[] =>
  (n ? nodes(n) : []).map((c) => {
    if (c.head !== 'container') return c.head
    if (text(c, 'role') === 'split') return `split:${text(c, 'axis')}(${shape(c).join(',')})`
    return text(c, 'name') ?? 'box'
  })

describe('splitting by col and row', () => {
  it('LANG-023: a run of cols is one split across, in the order written, with the text around it', () => {
    const { body, codes } = read(
      '[main:\nBefore.\n[col: A]\n[col: B]\nBetween.\n[col: C]\nAfter.\n]',
    )
    expect(codes).toEqual([])
    expect(shape(body)).toEqual(['p', 'split:x(col,col)', 'p', 'split:x(col)', 'p'])
  })

  it('LANG-023: rows split a col, and cols a row, as deep as written', () => {
    const { body } = read('[col:\n[row: Top]\n[row: Bottom]\n]\n[col: Right]')
    expect(shape(body)).toEqual(['split:x(col,col)'])
    const split = body ? nodes(body)[0] : undefined
    const left = split ? nodes(split)[0] : undefined
    expect(shape(left)).toEqual(['split:y(row,row)'])
  })

  it('LANG-023: weight is a positive number; anything else is said and counts as 1 in the drawing', () => {
    const { body, codes } = read(
      '[col weight=2: A]\n[col weight=0.5: B]\n[col weight=0: C]\n[col weight=wide: D]',
    )
    expect(codes).toEqual([
      ['bad-weight', '0'],
      ['bad-weight', 'wide'],
    ])
    const split = body ? nodes(body)[0] : undefined
    expect(split ? nodes(split).map((c) => attr(c, 'weight')) : []).toEqual([
      { type: 'number', n: 2 },
      { type: 'number', n: 0.5 },
      { type: 'number', n: 0 },
      { type: 'word', value: 'wide' },
    ])
  })

  it('LANG-023: rows split only a height that is known; elsewhere they stay in the flow, and that is said', () => {
    // A koma placed with no height: its rows cannot share one.
    const loose = read('[box x=10% y=10% w=50%:\n[row: A]\n[row: B]\n]')
    expect(loose.codes).toEqual([['split-unresolved', 'row']])
    const box = nodes(loose.page).find((k) => text(k, 'name') === undefined && attr(k, 'x'))
    expect(shape(box)).toEqual(['row', 'row'])
    // With a height, or in the body, they do.
    expect(read('[box x=10% y=10% w=50% h=40%:\n[row: A]\n[row: B]\n]').codes).toEqual([])
    expect(read('[row: A]\n[row: B]').codes).toEqual([])
    // Rows in a col of a split in the body: that height is known too.
    expect(read('[col:\n[row: A]\n[row: B]\n]\n[col: C]').codes).toEqual([])
  })

  it('LANG-023: a col or a row that says where it sits is placed freely, not a region', () => {
    const { page: p, codes } = read(
      '[box x=0 y=0 w=100% h=100%:\n[col #free x=10% y=10% w=20%: Free]\n[col #normal: Normal]\n]',
    )
    expect(codes).toEqual([])
    const box = nodes(p).find((k) => attr(k, 'w'))
    expect(shape(box)).toEqual(['col', 'split:x(col)'])
  })

  it('LANG-023: the gap style of what holds a split goes to the split, and free komas stay out of it', () => {
    const { page } = read(
      '[box x=0 y=0 w=100% h=50% style="gap: 24px":\n[col: A]\n[box x=10% y=10%: Free]\n[col: B]\n]',
    )
    const box = nodes(page).find((k) => attr(k, 'style'))
    expect(shape(box)).toEqual(['split:x(col)', 'box', 'split:x(col)'])
    const split = box ? nodes(box)[0] : undefined
    expect(split && text(split, 'gap')).toBe('24px')
  })

  it('LANG-023: two gaps are the row gap, then the column gap; a gap attribute is no gap', () => {
    const splitOf = (body: string) => {
      let found: Node | undefined
      walk(read(body).page, (n) => {
        if (!found && text(n, 'role') === 'split') found = n
      })
      return found
    }
    const across = splitOf('[box x=0 y=0 h=400px style="gap: 10px 30px":\n[col: A]\n[col: B]\n]')
    expect(across && text(across, 'gap')).toBe('30px')
    const down = splitOf('[box x=0 y=0 h=400px style="gap: 10px 30px":\n[row: A]\n[row: B]\n]')
    expect(down && text(down, 'gap')).toBe('10px')
    const old = splitOf('[box x=0 y=0 h=400px gap=24px:\n[col: A]\n[col: B]\n]')
    expect(old && attr(old, 'gap')).toBeUndefined()
  })

  it('LANG-023: a gap is a length calc() can take: a bare zero is 0px, lengths stay, the rest is the theme gap', () => {
    expect(calcGap('0')).toBe('0px')
    expect(calcGap('0.0')).toBe('0px')
    expect(calcGap('0px')).toBe('0px')
    expect(calcGap('1em')).toBe('1em')
    expect(calcGap('2%')).toBe('2%')
    expect(calcGap('normal')).toBe('0px')
    expect(calcGap('var(--space)')).toBe('var(--space)')
    expect(calcGap('calc(1em + 2px)')).toBe('calc(1em + 2px)')
    for (const bad of ['8', 'inherit', 'wide', '1em;x']) expect(calcGap(bad)).toBeUndefined()
    const gapOf = (style: string) => {
      let found: Node | undefined
      walk(read(`[box x=0 y=0 h=400px style="${style}":\n[col: A]\n[col: B]\n]`).page, (n) => {
        if (!found && text(n, 'role') === 'split') found = n
      })
      return found && text(found, 'gap')
    }
    expect(gapOf('gap: 0')).toBe('0px')
    expect(gapOf('gap: 10px 0')).toBe('0px')
    expect(gapOf('gap: 0px')).toBe('0px')
    expect(gapOf('gap: 1em')).toBe('1em')
    expect(gapOf('gap: 2%')).toBe('2%')
    expect(gapOf('gap: 8')).toBeUndefined()
  })
})
