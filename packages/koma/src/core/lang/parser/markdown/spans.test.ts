import { describe, expect, it } from 'vitest'
import { applyChange, readText, setAttrs } from '../../text'
import { isContainer, type Node, nodes, pages, text } from '../../tree'

/** Every koma under a node, in order. */
const komas = (n: Node): Node[] =>
  nodes(n).flatMap((c) => [...(isContainer(c) ? [c] : []), ...komas(c)])
const slice = (src: string, r: { from: number; to: number } | undefined) =>
  r ? src.slice(r.from, r.to) : undefined

const two =
  '===\ntitle: Spans\n===\n\n[title: Before]\n+++\n---\nlayout: content\nid: second\n---\n[title: Koma]\n[main:\nlead line\n; hidden\nsecond line\n]\n\n[box .tint x=60% y=70%:\n## Inside\n- one\n]\n'

describe('where the deck finds things in Koma text', () => {
  it("LANG-002: a #lang line declares nothing; it is the first page's text, where it was written", () => {
    const src = '#lang koma 1\n+++\n\n[title: A]\n'
    const [first, second] = pages(readText(src).tree)
    expect(slice(src, first?.src)).toBe('#lang koma 1')
    expect(second && komas(second).some((k) => text(k, 'name') === 'title')).toBe(true)
  })

  it('LANG-003: each page knows its marker, settings and body ranges', () => {
    const [first, second] = pages(readText(two).tree)
    expect(slice(two, first?.src)).toBe('[title: Before]')
    expect(slice(two, first?.src?.head)).toBe('')
    expect(slice(two, second?.src?.head)).toBe('')
    expect(
      two.slice(second?.src?.from).startsWith('+++\n---\nlayout: content\nid: second\n---'),
    ).toBe(true)
    // Editable content begins after its settings block; the page itself still covers settings.
    expect(slice(two, second?.src?.body)).toBe(two.slice(two.indexOf('[title: Koma]')))
    expect(second?.src?.to).toBe(two.length)
  })

  it('LANG-004: one-line and many-line boxes know where their content is', () => {
    const second = pages(readText(two).tree)[1]
    const [title, note] = second
      ? komas(second).filter((k) => k.src && text(k, 'role') !== 'main')
      : []
    expect(slice(two, title?.src?.body)).toBe('Koma')
    expect(slice(two, note?.src?.head)).toBe('box .tint x=60% y=70%')
    expect(slice(two, note?.src?.body)).toBe('## Inside\n- one')
    const empty = readText('+++\n\n[col1 grow=2:]\n[box x=1%:\n]')
    const [col, box] = komas(empty.tree).filter((k) => k.src && text(k, 'role') !== 'page')
    expect(col?.src?.body.from).toBe(col?.src?.body.to)
    expect(box?.src?.body.from).toBe(box?.src?.body.to)
  })

  it('LANG-004: top-level blocks know the lines they were read from, including literal ; lines inside a koma', () => {
    const second = pages(readText(two).tree)[1]
    const body = second && komas(second).find((k) => text(k, 'role') === 'main')
    const blocks = body ? nodes(body).filter((n) => n.head !== 'container') : []
    expect(blocks.map((b) => slice(two, b.at))).toEqual(['lead line\n; hidden\nsecond line'])
    const note = second && komas(second).find((k) => text(k, 'class') === 'tint')
    const inside = note ? nodes(note) : []
    expect(inside.map((b) => [b.head, slice(two, b.at)])).toEqual([
      ['h', '## Inside'],
      ['ul', '- one'],
    ])
    const title = second && komas(second).find((k) => text(k, 'name') === 'title')
    expect(title && slice(two, nodes(title)[0]?.at)).toBe('Koma')
  })

  it('LANG-014: removing an attribute changes that tag only, with the space before it', () => {
    const note = komas(readText(two).tree).find((k) => text(k, 'class') === 'tint')
    const change = note && setAttrs(two, note, { y: null, w: null })
    const after = change ? applyChange(two, change) : two
    const lines = (s: string) => s.split('\n')
    const changed = lines(two).flatMap((l, i) => (l === lines(after)[i] ? [] : [i]))
    expect(changed).toEqual([two.split('\n').findIndex((l) => l.startsWith('[box .tint'))])
    expect(lines(after)[changed[0] ?? -1]).toBe('[box .tint x=60%:')
    const title = (src: string) =>
      komas(readText(src).tree).filter((k) => text(k, 'name') === 'title')[1]
    const at = title(after)
    const moved = at && setAttrs(after, at, { x: { type: 'length', n: 5, unit: '%' } })
    const placed = moved ? applyChange(after, moved) : after
    expect(placed.split('\n').find((line) => line.startsWith('[title x=5%'))).toBe(
      '[title x=5%: Koma]',
    )
    const again = title(placed)
    const back = again && setAttrs(placed, again, { x: null })
    expect(back && applyChange(placed, back)).toBe(after)
  })
})
