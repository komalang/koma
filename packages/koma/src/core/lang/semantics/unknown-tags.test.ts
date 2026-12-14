import { describe, expect, it } from 'vitest'
import { SLOT_NAMES } from '../parser/tag'
import { readText, readWritten, resolve } from '../text'
import { type Node, nodes, text, textOf, walk } from '../tree'
import { readKomaTheme } from './pages/koma-theme'

const source =
  '[title: Safe]\r\n[lab-theorem #odd x=5%: Hidden]\r\n[main:\r\n  [mystery:\r\n    [box: Hidden child]\r\n    [^secret]: Hidden note\r\n  ]\r\n  Visible\r\n]\r\n'
const names = (read: ReturnType<typeof readText>) => {
  const found: string[] = []
  walk(read.tree, (node) => {
    if (node.src?.kind === 'element') found.push(text(node, 'name') ?? 'box')
  })
  return found
}
describe('LANG-006: an unknown element is said and drawn as a plain box', () => {
  it('reports exact source ranges, including nested descendants, and keeps their content as boxes', () => {
    const written = readWritten(source)
    expect(names(written)).toContain('lab-theorem')
    const read = resolve(written)
    expect(read.findings.filter((f) => f.code === 'unknown-tag')).toEqual([
      {
        level: 'error',
        code: 'unknown-tag',
        line: 2,
        detail: 'lab-theorem',
        range: { from: source.indexOf('[lab-theorem'), to: source.indexOf('Hidden]') + 8 },
      },
      {
        level: 'error',
        code: 'unknown-tag',
        line: 4,
        detail: 'mystery',
        range: { from: source.indexOf('[mystery'), to: source.indexOf('  ]') + 4 },
      },
    ])
    // Their names are set aside: each is a box, with its content, children and footnotes drawn.
    expect(names(read)).toEqual(['title', 'box', 'main', 'box', 'box'])
    expect(JSON.stringify(read.tree)).toContain('Hidden child')
    expect(JSON.stringify(read.tree)).toContain('Hidden note')
    expect(source).toContain('Hidden note')
  })
  it('sets aside the name and every attribute: the box takes no slot, place, class or style', () => {
    const read = resolve(readWritten('[titel #odd .card x=5% style="color: red": Typo]\n'))
    const drawn: Node[] = []
    walk(read.tree, (node) => {
      if (node.src?.kind === 'element') drawn.push(node)
    })
    expect(drawn.map((node) => [node.attrs, node.unknownTag, textOf(node)])).toEqual([
      [[], 'titel', 'Typo'],
    ])
    expect(read.findings.map((f) => [f.code, f.level, f.detail])).toEqual([
      ['unknown-tag', 'error', 'titel'],
    ])
  })
  it('LANG-004: keeps [notes: …] out of every page', () => {
    const read = resolve(readWritten('[title: Public]\n[notes: Presenter only]\n'))
    expect(JSON.stringify(read.tree)).not.toContain('Presenter only')
    expect(read.findings.map((f) => f.code)).toEqual(['unknown-tag'])
  })
  it('accepts declared tags independently of layout slots', () => {
    const read = readText(
      '[main:\n  [lab-metric: Good]\n  [col:\n    [row: Good]\n  ]\n]\n',
      {
        dashboard: { 'lab-metric': [1, 2, 30, 40] },
      },
      { 'lab-metric': { extends: 'box' } },
    )
    expect(read.findings.some((f) => f.code === 'unknown-tag')).toBe(false)
    expect(names(read)).toContain('lab-metric')
    const inherited = Object.create({ dashboard: { 'lab-metric': [1, 2, 30, 40] } })
    expect(readText('[lab-metric: Bad]', inherited).findings[0]?.code).toBe('unknown-tag')
    expect(
      readText('[lab-metric: Bad]', { dashboard: { 'lab-metric': [1, 2, 30, 40] } }).findings[0]
        ?.code,
    ).toBe('unknown-tag')
    expect(
      readText('[lab-metric: Good]', {}, { 'lab-metric': { extends: 'box' } }).findings,
    ).toEqual([])
  })
  it('can resolve again after definitions arrive, without changing source or losing unknown children', () => {
    const read = readWritten('[lab-theorem: Example]\n')
    resolve(read)
    expect(names(read)).not.toContain('lab-theorem')
    resolve(
      read,
      { content: { 'lab-theorem': [1, 2, 30, 40] } },
      { 'lab-theorem': { extends: 'box' } },
    )
    expect(names(read)).toContain('lab-theorem')
    expect(read.findings.some((f) => f.code === 'unknown-tag')).toBe(false)
  })
  it('does not classify Markdown links, escaped examples, fences or theme definition examples as unknown', () => {
    const read = readText(
      '[main:\n[docs](https://example.com)\n\\[lab-theorem: Literal]\n```text\n[mystery: Code]\n```\n]\n',
    )
    expect(read.findings.some((f) => f.code === 'unknown-tag')).toBe(false)
    const theme = readKomaTheme(
      '===\ntags: {lab-theorem: {extends: box}}\n===\n+++\n---\nlayout: custom\n---\n[lab-theorem x=1% y=2% w=30% h=40%: Sample]\n',
    )
    expect(theme.problems).toEqual([])
    expect(Object.keys(theme.komaLayouts.custom ?? {})).toEqual(['lab-theorem'])
    expect(nodes(readWritten('[lab-theorem: Example]').tree)).toHaveLength(1)
  })
})

it('LANG-006: repeated resolution draws a newly undefined element once, with its footnote once', () => {
  const read = readWritten('[lab-theorem:\n  Hidden body\n  [^secret]: Hidden note\n]\n')
  resolve(read)
  resolve(
    read,
    { content: { 'lab-theorem': [1, 2, 30, 40] } },
    { 'lab-theorem': { extends: 'box' } },
  )
  expect(JSON.stringify(read.tree)).toContain('Hidden note')
  resolve(read)
  expect(JSON.stringify(read.tree).split('Hidden note')).toHaveLength(2)
  expect(JSON.stringify(read.tree).split('Hidden body')).toHaveLength(2)
  expect(read.findings.filter((finding) => finding.code === 'unknown-tag')).toHaveLength(1)
})

it('LANG-006, LANG-007: every registered standard field, including footer after integration, remains defined', () => {
  for (const name of SLOT_NAMES) {
    const source = `[${name}: credit]\n`
    const read = readText(source)
    expect(
      read.findings.some((finding) => finding.code === 'unknown-tag'),
      source,
    ).toBe(false)
    expect(names(read), source).toContain(name)
  }
})
