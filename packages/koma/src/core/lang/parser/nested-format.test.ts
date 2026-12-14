import { describe, expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../format'
import { applyChange, readText, setAttrs } from '../text'
import { tokenize } from '../tokens'
import { type Child, type Node, px, text, walk } from '../tree'
import { scanLines } from './lines'
import { readTag } from './tag'

const format = (src: string, range?: { from: number; to: number }) =>
  applyChanges(src, formatKoma(src, range).changes)
const meaning = (src: string) => {
  const strip = (n: Child): unknown =>
    typeof n === 'string' ? n : [n.head, n.attrs, n.children.map(strip)]
  return strip(readText(src).tree)
}
const find = (src: string, id: string): Node => {
  let found: Node | undefined
  walk(readText(src).tree, (n) => {
    if (text(n, 'id') === id) found = n
    return undefined
  })
  if (!found) throw new Error(`Missing ${id}`)
  return found
}

describe('nested structure formatting', () => {
  it('LANG-004: unknown attribute names inherited from Object do not crash or become length fields', () => {
    const src = '+++\n\n[box constructor=1px toString=0: Keep]\n'
    expect(() => readText(src)).not.toThrow()
    expect(() => tokenize(src)).not.toThrow()
    // Neither is an attribute of the language: each is said, and the line is formatted as before.
    expect(readText(src).findings.map((f) => [f.code, f.detail])).toEqual([
      ['unknown-attribute', 'constructor'],
      ['unknown-attribute', 'toString'],
    ])
    expect(format(src)).toBe('+++\n\n[box constructor=1px toString=0:\n  Keep\n]\n')
    expect(readTag('box constructor=1px toString=0: Keep', true)?.attrs).toEqual([
      ['constructor', px(1)],
      ['toString', { type: 'number', n: 0 }],
    ])
  })

  it('LANG-004, LANG-005: a multiline terminal colon is a boundary, not part of a length or quoted value', () => {
    for (const h of ['box w=96px:', 'box w=96px :', 'col:', 'box label="a:b":']) {
      const tag = readTag(h, false)
      expect(tag?.colon).toBe(true)
      expect(tag?.problems).toEqual([])
    }
    expect(readTag('box w=96px:', false)?.attrs).toContainEqual(['w', px(96)])
    expect(readTag('box url=https://example.org/a:b', false)?.colon).toBe(false)
    expect(readTag('box label="ends:"', false)?.colon).toBe(false)
    expect(readTag('box: this must not vanish', false)).toBeNull()
    const payload = '[box: this must not vanish\nbody\n]\n'
    expect(format(payload)).toBe('[box:\n  this must not vanish\n  body\n]\n')
    expect(scanLines(payload).lines[0]?.kind).toBe('open')
    expect(readText(payload).findings.map((f) => f.code)).not.toContain('stray-close-line')
    expect(meaning(format(payload))).toEqual(meaning(payload))
    const src = '[box w=96px:\n[col: A]\n[col: B]\n]\n'
    expect(readText(src).findings).toEqual([])
    expect(
      tokenize(src)
        .filter((t) => t.tag === 'attr-number')
        .map((t) => src.slice(t.from, t.to)),
    ).toEqual(['96px'])
    expect(
      tokenize(src)
        .filter((t) => t.tag === 'separator')
        .map((t) => src.slice(t.from, t.to)),
    ).toEqual(['=', ':', ':', ':'])
    expect(format(src)).toBe('[box w=96px:\n  [col: A]\n  [col: B]\n]\n')
  })

  it('LANG-019, LANG-004: indents structure and body margins, preserves payload meaning, and is idempotent', () => {
    const src =
      '[box w=96px:\r\n[col:\r\n    - item\r\n      - nested item\r\n    ```text\r\n        [box: code]\r\n    ```\r\n    $$\r\n      x_{[i]}\r\n    $$\r\n[box #deep:\r\n[box #leaf: 😀 **text**]\r\n]\r\n]\r\n[col: B]\r\n]\r\n"""\r\n[box: private]\r\n"""\r\n'
    const out = format(src)
    expect(out).toContain('  [col:\r\n    - item\r\n      - nested item\r\n')
    expect(out).toContain(
      '    [box #deep:\r\n      [box #leaf:\r\n        😀 **text**\r\n      ]\r\n    ]\r\n  ]\r\n',
    )
    expect(out).toContain(
      '    ```text\r\n        [box: code]\r\n    ```\r\n    $$\r\n      x_{[i]}\r\n    $$',
    )
    expect(out).toContain('"""\r\n[box: private]\r\n"""')
    expect(meaning(out)).toEqual(meaning(src))
    expect(formatKoma(out).changes).toEqual([])
    expect(readText(out).findings).toEqual([])
  })

  it('LANG-019: preserves indentation that is payload, unknown or incomplete, rather than trimming every line', () => {
    const src =
      '    [box: root code]\n[box:\n    [box: inner code]\n  [TODO]\n   [box: wrong depth]\n]\n  [box:\nunfinished\n'
    const before = scanLines(src)
      .lines.filter((l) => l.kind === 'text')
      .map((l) => l.text)
    const out = format(src)
    expect(
      scanLines(out)
        .lines.filter((l) => l.kind === 'text')
        .map((l) => l.text),
    ).toEqual(before)
    expect(out).toBe(src)
  })

  it('LANG-019, LANG-014: selection uses whole enclosing structure and writers target indented tags exactly', () => {
    const src =
      '[title   Outside]\n[box #outer:\n[col:\n[box #leaf x=10px: 😀 text]\n]\n]\n[subtitle   Outside]\n'
    const at = src.indexOf('😀')
    const out = format(src, { from: at, to: at })
    expect(out).toBe(
      '[title   Outside]\n[box #outer:\n  [col:\n    [box #leaf x=10px:\n      😀 text\n    ]\n  ]\n]\n[subtitle   Outside]\n',
    )
    const before = `; prefix\r\n${out}`
    const leaf = find(before, 'leaf')
    const change = setAttrs(before, leaf, { x: px(24) })
    if (!change) throw new Error('Missing attribute edit')
    const moved = applyChange(before, change)
    expect(moved).toBe(before.replace('x=10px', 'x=24px'))
    expect(moved.slice(find(moved, 'leaf').src?.head.from, find(moved, 'leaf').src?.head.to)).toBe(
      'box #leaf x=24px',
    )
  })
})
