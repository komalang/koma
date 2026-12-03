import { describe, expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../core/lang/format'
import { readText } from '../core/lang/text'
import { pages, textOf, walk } from '../core/lang/tree'
import {
  emitKoma,
  escapeText,
  flowOnly,
  type PagePlan,
  type SlotContext,
  type SlotInference,
  writeInline,
} from './emit'
import type {
  ImportedDeck,
  ImportedFrame,
  ImportedListItem,
  ImportedMetadata,
  ImportedSlide,
  ImportWarningKind,
} from './ir'

const deck = (slides: ImportedSlide[], rest: Partial<ImportedDeck> = {}): ImportedDeck => ({
  format: { id: 'fixture' },
  metadata: {},
  slides,
  assets: [],
  warnings: [],
  ...rest,
})

const tidy = (source: string) => applyChanges(source, formatKoma(source).changes)
const errors = (source: string) =>
  readText(source).findings.filter((finding) => finding.level === 'error')

const PIXEL = new Uint8Array([0x89, 0x50, 0x4e, 0x47])
const nested: ImportedListItem = {
  text: [{ text: 'Snails' }],
  children: { kind: 'list', ordered: true, items: [{ text: [{ text: 'Periwinkle' }] }] },
}
const placed: ImportedFrame = { x: 10, y: 62.5, w: 33.333, h: 20 }
const metadata: ImportedMetadata = {
  title: 'Tide Pools',
  aspectRatio: { width: 12192000, height: 6858000 },
}
const leftOut: ImportWarningKind = 'unsupported'

const talk = deck(
  [
    {
      elements: [
        { kind: 'heading', level: 1, text: [{ text: 'Tide Pools of Velmar' }] },
        {
          kind: 'paragraph',
          text: [
            { text: 'Survey by ' },
            { text: 'the harbour club', bold: true },
            { text: ', see ' },
            { text: 'notes', link: 'https://example.invalid/notes' },
            { text: '.' },
          ],
        },
      ],
      notes: 'Welcome everyone.\n\nMention the low tide.',
    },
    {
      elements: [
        { kind: 'heading', level: 2, text: [{ text: 'Counts' }] },
        {
          kind: 'list',
          ordered: false,
          items: [{ text: [{ text: 'Crabs' }] }, nested],
        },
        {
          kind: 'table',
          header: [[{ text: 'Pool' }], [{ text: 'Count' }]],
          rows: [[[{ text: 'North' }], [{ text: '12' }]], [[{ text: 'South' }]]],
        },
        { kind: 'code', language: 'python', code: 'print("tide")\n' },
        { kind: 'math', tex: 'E = mc^2' },
        { kind: 'image', asset: 'img1', alt: 'A pool' },
        {
          kind: 'box',
          frame: placed,
          elements: [{ kind: 'paragraph', text: [{ text: 'Placed note' }] }],
        },
      ],
    },
  ],
  {
    metadata,
    assets: [
      { id: 'img1', name: 'media/image 1.png', bytes: PIXEL },
      { id: 'unused', name: 'image 1.png', bytes: PIXEL },
    ],
  },
)

describe('IO-012: the shared emitter writes Koma from the imported form', () => {
  it('IO-012: settings, pages, every element kind and notes, in the formatted form', () => {
    const { source } = emitKoma(talk)
    expect(source).toBe(
      [
        '===',
        'title: Tide Pools',
        'size: 16:9',
        '===',
        '',
        '# Tide Pools of Velmar',
        '',
        'Survey by **the harbour club**, see [notes](https://example.invalid/notes).',
        '',
        '"""',
        'Welcome everyone.',
        '',
        'Mention the low tide.',
        '"""',
        '',
        '+++',
        '',
        '## Counts',
        '',
        '- Crabs',
        '- Snails',
        '  1. Periwinkle',
        '',
        '| Pool | Count |',
        '| --- | --- |',
        '| North | 12 |',
        '| South |  |',
        '',
        '```python',
        'print("tide")',
        '```',
        '',
        '$$',
        'E = mc^2',
        '$$',
        '',
        '![A pool](assets/image-1.png)',
        '',
        '[box x=10% y=62.5% w=33.33% h=20%:',
        '  Placed note',
        ']',
        '',
      ].join('\n'),
    )
    // LANG-019: what the emitter writes is already what `koma format` keeps.
    expect(tidy(source)).toBe(source)
    expect(errors(source)).toEqual([])
    expect(pages(readText(source).tree)).toHaveLength(2)
  })

  it('IO-012: the assets the source names, each once under assets/, ready for a .komadoc', () => {
    const named = deck(
      [
        {
          elements: [
            { kind: 'image', asset: 'a', alt: '' },
            { kind: 'image', asset: 'b', alt: '' },
            { kind: 'image', asset: 'c', alt: '' },
            { kind: 'image', asset: 'missing', alt: '' },
          ],
        },
      ],
      {
        assets: [
          { id: 'a', name: 'Chart.PNG', bytes: PIXEL },
          { id: 'b', name: 'chart.png', bytes: PIXEL },
          { id: 'c', name: '../../etc/..hidden', bytes: PIXEL },
          { id: 'spare', name: 'spare.png', bytes: PIXEL },
        ],
      },
    )
    const { source, assets, warnings } = emitKoma(named)
    expect([...assets.keys()]).toEqual(['assets/Chart.PNG', 'assets/chart-2.png', 'assets/hidden'])
    expect(source).toContain('![](assets/chart-2.png)')
    expect(warnings).toEqual([
      expect.objectContaining({
        kind: 'unreadable',
        page: 1,
        summary: expect.stringContaining('missing'),
      }),
    ])
  })

  it('IO-012: the reader’s warnings come through, and Koma without an author setting keeps it as a comment', () => {
    const { source, warnings } = emitKoma(
      deck([{ elements: [] }, { elements: [{ kind: 'paragraph', text: [{ text: 'Two' }] }] }], {
        metadata: { author: 'Rin Okabe', aspectRatio: { width: 4, height: 3 } },
        warnings: [{ kind: leftOut, page: 2, summary: 'A fictional effect was left out' }],
      }),
    )
    expect(source).toBe('===\nsize: 4:3\n===\n\n; author: Rin Okabe\n\n+++\n\nTwo\n')
    expect(warnings).toEqual([
      { kind: 'unsupported', page: 2, summary: 'A fictional effect was left out' },
    ])
    expect(emitKoma(deck([], { metadata: { aspectRatio: { width: 3, height: 1 } } })).source).toBe(
      '===\nsize: 3240 x 1080\n===\n',
    )
    const empties = deck([
      { elements: [] },
      { elements: [{ kind: 'paragraph', text: [{ text: 'Middle' }] }] },
      { elements: [] },
    ])
    const { source: spaced, warnings: dropped, firstPageLeftOut } = emitKoma(empties)
    // Warnings count the input's pages; the app moves later ones up one (IO-022).
    expect(firstPageLeftOut).toBe(true)
    // Koma has no empty first page; a later one is its `+++` alone.
    expect(spaced).toBe('Middle\n\n+++\n')
    expect(dropped).toEqual([
      {
        kind: 'unsupported',
        code: 'empty-first-page',
        page: 1,
        summary: 'The empty first page is left out',
      },
    ])
    expect(tidy(spaced)).toBe(spaced)
    expect(pages(readText(spaced).tree)).toHaveLength(2)
    expect(emitKoma(deck([])).source).toBe('')
  })

  it('IO-012: plain text never becomes Koma syntax', () => {
    const shownAsIs = [
      '# not a heading',
      '+++',
      '---',
      '; not a comment',
      '[box: not an element]',
      '- not a list',
      '2) not a list',
      'a *b* _c_ __d__ ==e== ~~f~~ `g` $h$ x^{2} H_{2}O <i> {.k} | \\ 1. & : """',
    ]
    // Koma has no escape for these starts; they stay text, with the backslash showing.
    const withBackslash = ['"""', '::: x=1%', '1. not a list', ': not a definition']
    const lines = [...shownAsIs, ...withBackslash]
    const { source, warnings } = emitKoma(
      deck([{ elements: [{ kind: 'paragraph', text: [{ text: lines.join('\n') }] }] }]),
    )
    expect(errors(source)).toEqual([])
    const [page, ...more] = pages(readText(source).tree)
    expect(more).toEqual([])
    const heads = new Set<string>()
    if (page) walk(page, (node) => void heads.add(node.head))
    expect([...heads].sort()).toEqual(['br', 'container', 'p'])
    const shown = textOf(page ?? '')
    for (const line of shownAsIs) expect(shown).toContain(line)
    expect(source).toBe(
      [
        '\\# not a heading',
        '\\+++',
        '\\---',
        '\\; not a comment',
        '\\[box: not an element\\]',
        '\\- not a list',
        '2\\) not a list',
        'a \\*b\\* \\_c\\_ \\_\\_d\\_\\_ \\=\\=e\\=\\= \\~\\~f\\~\\~ \\`g\\` \\$h\\$ x\\^\\{2\\} H\\_\\{2\\}O \\<i\\> \\{.k\\} \\| \\\\ 1. & : """',
        '\\"""',
        '\\::: x\\=1%',
        '1\\. not a list',
        '\\: not a definition',
        '',
      ].join('\n'),
    )
    expect(warnings).toEqual([
      {
        kind: 'unsupported',
        code: 'unescapable-lines',
        params: { count: 4 },
        page: 1,
        summary: expect.stringContaining('4 line(s)'),
      },
    ])
    // Inside a list item, a heading or a cell, the first line is not a line start.
    expect(
      emitKoma(
        deck([
          {
            elements: [
              { kind: 'heading', level: 2, text: [{ text: '1. First' }] },
              { kind: 'list', ordered: false, items: [{ text: [{ text: '# one\n- two' }] }] },
            ],
          },
        ]),
      ),
    ).toEqual({
      source: '## 1. First\n\n- # one\n  \\- two\n',
      assets: new Map(),
      warnings: [],
      firstPageLeftOut: false,
    })
    expect(escapeText('+++\n"""')).toBe('\\+++\n\\"""')
  })

  it('IO-012: marks touch their text, and code keeps its own backticks', () => {
    expect(
      writeInline([
        { text: 'a ' },
        { text: ' bold ', bold: true },
        { text: 'both', bold: true, italic: true },
        { text: 'x`y', code: true },
        { text: ' under', underline: true, strike: true },
        { text: 'go', link: 'https://example.invalid/a b' },
        { text: 'x^2', math: true },
      ]),
    ).toBe('a  **bold** ***both***``x`y`` __~~under~~__[go](<https://example.invalid/a b>)$x^2$')
    // Neighbouring runs with the same marks are one span.
    expect(
      writeInline([
        { text: 'one ', bold: true },
        { text: 'two', bold: true },
      ]),
    ).toBe('**one two**')
  })

  it('IO-012: a deck that is one raw Koma block is written byte for byte', () => {
    const raw = '﻿**Word**\r\n\r\nno final newline'
    const only = deck([{ elements: [{ kind: 'koma', source: raw }] }])
    expect(emitKoma(only).source).toBe(raw)
    expect(emitKoma(only).assets.size).toBe(0)
  })

  it('IO-012, AGE-704: slot inference is a step of its own that chooses a layout and fills its slots', () => {
    const titled: SlotInference = (slide, context: SlotContext): PagePlan => {
      const [first, ...rest] = slide.elements
      // Pages it has nothing to say about are left to the default.
      if (first?.kind !== 'heading' || context.page !== 1) return flowOnly(slide, context)
      return {
        layout: 'cover',
        slots: [{ name: 'title', elements: [{ kind: 'paragraph', text: first.text }] }],
        flow: rest,
      }
    }
    const { source } = emitKoma(talk, { inferSlots: titled })
    expect(source).toContain(
      '===\n\n---\nlayout: cover\n---\n\n[title: Tide Pools of Velmar]\n\nSurvey by',
    )
    expect(source).toContain('+++\n\n## Counts')
    expect(tidy(source)).toBe(source)
    expect(errors(source)).toEqual([])
  })

  it('IO-012, IO-016: a page keeps the layout and frames its reader names, and columns keep their weights', () => {
    const page = deck([
      {
        layout: 'cover',
        slots: [{ name: 'title', elements: [{ kind: 'koma', source: '**Kelp** Notes' }] }],
        elements: [],
      },
      {
        slots: [
          { name: 'title', elements: [{ kind: 'koma', source: '調査地' }] },
          {
            name: 'main',
            elements: [
              {
                kind: 'columns',
                columns: [
                  {
                    weight: 2,
                    elements: [{ kind: 'paragraph', text: [{ text: 'North *reef*' }] }],
                  },
                  { elements: [{ kind: 'koma', source: '- 南\n- 浅い' }] },
                  { weight: 1, elements: [] },
                ],
              },
            ],
          },
        ],
        elements: [],
        notes: 'Say why.',
      },
    ])
    const { source } = emitKoma(page)
    expect(source).toBe(
      '---\nlayout: cover\n---\n\n[title:\n  **Kelp** Notes\n]\n\n+++\n\n[title: 調査地]\n\n[main:\n  [col weight=2:\n    North \\*reef\\*\n  ]\n  [col:\n    - 南\n    - 浅い\n  ]\n  [col:]\n]\n\n"""\nSay why.\n"""\n',
    )
    expect(tidy(source)).toBe(source)
    expect(errors(source)).toEqual([])
  })

  it('IO-012, IO-019: a picture of a PDF asset names its page', () => {
    const { source, assets } = emitKoma(
      deck([{ elements: [{ kind: 'image', asset: 'doc', alt: '', page: 2 }] }], {
        assets: [{ id: 'doc', name: 'Talk.pdf', bytes: PIXEL }],
      }),
    )
    expect(source).toBe('![](assets/Talk.pdf#page=2)\n')
    expect([...assets.keys()]).toEqual(['assets/Talk.pdf'])
    expect(errors(source)).toEqual([])
  })
})
