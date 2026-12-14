import { describe, expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../../format'
import { readText } from '../../text'
import { type Child, type Node, nodes, pages, text } from '../../tree'

/** The tree as it draws: no place in the source, no group, so a group shows only if it changes this. */
const drawn = (src: string) => {
  const strip = (child: Child): unknown =>
    typeof child === 'string'
      ? child
      : {
          head: child.head,
          attrs: child.attrs,
          ...(child.generated ? { generated: child.generated } : {}),
          children: child.children.map(strip),
        }
  return strip(readText(src).tree)
}
const codes = (src: string) => readText(src).findings.map((f) => [f.code, f.level, f.detail])
const page = (src: string) => pages(readText(src).tree)[0] as Node
const ENDINGS = { LF: '\n', CRLF: '\r\n', CR: '\r' } as const

describe('LANG-027: a group holds elements without being one', () => {
  for (const [name, eol] of Object.entries(ENDINGS)) {
    const lines = (...l: string[]) => l.join(eol) + eol

    it(`reads what it holds as if it were not written (${name})`, () => {
      const bare = lines(
        '[title: Title]',
        '[box x=10% y=60% w=20%: One]',
        '[line x1=100 y1=700 x2=400 y2=700:]',
        '[col: Left]',
        '[col: Right]',
      )
      const grouped = lines(
        '[group #legend .tint:',
        '  [title: Title]',
        '  [group:',
        '    [box x=10% y=60% w=20%: One]',
        '    [line x1=100 y1=700 x2=400 y2=700:]',
        '  ]',
        '  [col: Left]',
        ']',
        '[col: Right]',
      )
      expect(drawn(grouped)).toEqual(drawn(bare))
      expect(codes(grouped)).toEqual(codes(bare))
    })

    it(`keeps where each group is written, outermost first (${name})`, () => {
      const src = lines('[group:', '  [group:', '    [box x=1% y=1%: A]', '  ]', ']')
      const box = nodes(page(src)).find((k) => text(k, 'name') === undefined && k.src)
      expect(box?.groups?.map((g) => src.slice(g.from, g.head.to))).toEqual(['[group', '[group'])
      expect(box?.groups?.map((g) => g.from)).toEqual([0, src.indexOf('  [group') + 2])
      // A group spans its own lines, as any element written over several lines does.
      const outer = box?.groups?.[0]
      const inner = box?.groups?.[1]
      expect(src.slice(outer?.from, outer?.to).trimEnd()).toBe(src.trimEnd())
      expect(src.slice(inner?.from, inner?.to).trimEnd()).toBe(
        lines('[group:', '    [box x=1% y=1%: A]', '  ]').trimEnd(),
      )
    })

    it(`says an attribute other than id, class, step and step-effect, and an empty group (${name})`, () => {
      expect(
        codes(lines('[group x=10% step=2 step-effect=fade: [box x=1% y=1%: A]]')).filter(
          ([code]) => code === 'group-attribute',
        ),
      ).toEqual([['group-attribute', 'warning', 'x']])
      expect(codes(lines('[group #a .b:', '  [box x=1% y=1%: A]', ']'))).toEqual([])
      expect(codes(lines('[group:]'))).toEqual([['empty-group', 'warning', undefined]])
      expect(codes(lines('[group:', '', '; only a comment', ']'))).toEqual([
        ['empty-group', 'warning', undefined],
      ])
    })

    it(`places the bare text it holds in its parent's flow (${name})`, () => {
      expect(drawn(lines('[group:', '  Text', ']'))).toEqual(drawn(lines('Text')))
      expect(drawn(lines('[box x=1% y=1%:', '  [group:', '    Inside', '  ]', ']'))).toEqual(
        drawn(lines('[box x=1% y=1%:', '  Inside', ']')),
      )
    })

    it(`is held whole without its colon, as any element is (${name})`, () => {
      const src = lines('[group', '  [box x=1% y=1%: A]', ']')
      expect(codes(src).map(([code]) => code)).toContain('missing-colon')
      expect(nodes(page(src)).some((k) => k.src)).toBe(false)
    })

    it(`formats like any other element that holds elements (${name})`, () => {
      const src = lines(
        '[group:',
        '[box x=1% y=1%: A]',
        '  [group:',
        '[box x=2% y=2%: B]',
        ']',
        ']',
      )
      const formatted = applyChanges(src, formatKoma(src).changes)
      expect(formatted).toBe(
        lines(
          '[group:',
          '  [box x=1% y=1%:',
          '    A',
          '  ]',
          '  [group:',
          '    [box x=2% y=2%:',
          '      B',
          '    ]',
          '  ]',
          ']',
        ),
      )
      expect(drawn(formatted)).toEqual(drawn(src))
    })
  }
})
