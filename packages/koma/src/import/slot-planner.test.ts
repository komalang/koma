import { describe, expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../core/lang/format'
import { readText } from '../core/lang/text'
import { emitKoma, flowOnly } from './emit'
import type {
  ImportedDeck,
  ImportedElement,
  ImportedFrame,
  ImportedPlaceholder,
  ImportedSlide,
} from './ir'
import { PLAN_THRESHOLD, planSlots, slotInferenceFor } from './slot-planner'

const deck = (slides: ImportedSlide[], rest: Partial<ImportedDeck> = {}): ImportedDeck => ({
  format: { id: 'pptx' },
  metadata: { author: 'Ada Fictional' },
  slides,
  assets: [{ id: 'reef', name: 'reef.png', bytes: new Uint8Array([0x89, 0x50]) }],
  warnings: [],
  ...rest,
})

const tidy = (source: string) => applyChanges(source, formatKoma(source).changes)
const errors = (source: string) =>
  readText(source).findings.filter((finding) => finding.level === 'error')

const heading = (text: string): ImportedElement => ({ kind: 'heading', level: 1, text: [{ text }] })
const para = (text: string): ImportedElement => ({ kind: 'paragraph', text: [{ text }] })
const list = (...items: string[]): ImportedElement => ({
  kind: 'list',
  ordered: false,
  items: items.map((text) => ({ text: [{ text }] })),
})
const image: ImportedElement = { kind: 'image', asset: 'reef', alt: 'A reef' }
const box: ImportedElement = {
  kind: 'box',
  frame: { x: 70, y: 80, w: 20, h: 10 },
  elements: [para('Aside')],
}

/** A slide from areas in order; each area is its role, elements and an optional frame. */
function slide(
  areas: [ImportedPlaceholder['role'] | 'free', ImportedElement[], ImportedFrame?][],
  rest: Partial<ImportedSlide> = {},
): ImportedSlide {
  const elements: ImportedElement[] = []
  const placeholders: ImportedPlaceholder[] = []
  for (const [role, held, frame] of areas) {
    if (role !== 'free')
      placeholders.push({
        role,
        start: elements.length,
        count: held.length,
        ...(frame && { frame }),
      })
    elements.push(...held)
  }
  return { elements, ...(placeholders.length ? { placeholders } : {}), ...rest }
}

const plan = (page: ImportedSlide, of: ImportedDeck = deck([page])) =>
  planSlots(page, { page: 1, deck: of })

const emitted = (of: ImportedDeck) => {
  const result = emitKoma(of, { inferSlots: slotInferenceFor(of) })
  expect(tidy(result.source)).toBe(result.source)
  expect(errors(result.source)).toEqual([])
  return result
}

describe('IO-021: slot inference plans presentation pages', () => {
  it('IO-021: a title page is a cover; the author and a date under the title fill their slots', () => {
    const cover = slide(
      [
        ['title', [heading('Tide Pools of Velmar')]],
        ['subtitle', [para('A fictional survey'), para('Ada Fictional'), para('3 March 2031')]],
      ],
      { sourceLayout: 'title' },
    )
    expect(plan(cover)).toEqual({
      layout: 'cover',
      slots: [
        { name: 'title', elements: [para('Tide Pools of Velmar')] },
        { name: 'subtitle', elements: [para('A fictional survey')] },
        { name: 'authors', elements: [para('Ada Fictional')] },
        { name: 'date', elements: [para('3 March 2031')] },
      ],
      flow: [],
    })
    const { source, warnings } = emitted(deck([cover]))
    expect(source).toBe(
      '---\nlayout: cover\n---\n\n; author: Ada Fictional\n\n[title: Tide Pools of Velmar]\n\n[subtitle: A fictional survey]\n\n[authors: Ada Fictional]\n\n[date: 3 March 2031]\n',
    )
    expect(warnings).toEqual([])
  })

  it('IO-021: a title and subtitle alone are a cover without the input naming its layout', () => {
    const cover = slide([
      ['title', [heading('Lantern Moths')]],
      ['subtitle', [para('Field notes')]],
    ])
    expect(plan(cover)).toMatchObject({ layout: 'cover' })
    // A title page with body content has no cover form; it is an ordinary page.
    const busy = slide(
      [
        ['title', [heading('Lantern Moths')]],
        ['body', [list('Wings')]],
      ],
      { sourceLayout: 'title' },
    )
    expect(plan(busy).layout).toBeUndefined()
  })

  it('IO-021: a title and body are [title:] and [main:]; free boxes keep their place in the flow', () => {
    const page = slide([
      ['title', [heading('Counts')]],
      ['body', [list('Crabs', 'Snails'), para('By hand.')]],
      ['free', [box]],
    ])
    expect(plan(page)).toEqual({
      slots: [
        { name: 'title', elements: [para('Counts')] },
        { name: 'main', elements: [list('Crabs', 'Snails'), para('By hand.')] },
      ],
      flow: [box],
    })
    const { source } = emitted(deck([page]))
    expect(source).toBe(
      '; author: Ada Fictional\n\n[title: Counts]\n\n[main:\n  - Crabs\n  - Snails\n\n  By hand.\n]\n\n[box x=70% y=80% w=20% h=10%:\n  Aside\n]\n',
    )
  })

  it('IO-021: body areas side by side are columns, weighted by width when they differ', () => {
    const page = slide([
      ['title', [heading('North and South')]],
      ['body', [list('Kelp')], { x: 5, y: 25, w: 40, h: 60 }],
      ['body', [list('Coral')], { x: 50, y: 25, w: 40, h: 60 }],
    ])
    expect(plan(page).slots[1]).toEqual({
      name: 'main',
      elements: [
        {
          kind: 'columns',
          columns: [{ elements: [list('Kelp')] }, { elements: [list('Coral')] }],
        },
      ],
    })
    const wide = slide([
      ['body', [para('Wide')], { x: 5, y: 25, w: 60, h: 60 }],
      ['body', [para('Narrow')], { x: 70, y: 25, w: 25, h: 60 }],
    ])
    expect(plan(wide).slots[0]?.elements[0]).toEqual({
      kind: 'columns',
      columns: [{ weight: 2.4, elements: [para('Wide')] }, { elements: [para('Narrow')] }],
    })
    // Without frames, a layout the input names two-column still says so.
    const named = slide(
      [
        ['body', [para('Left')]],
        ['body', [para('Right')]],
      ],
      { sourceLayout: 'twoObj' },
    )
    expect(plan(named).slots[0]?.elements[0]?.kind).toBe('columns')
    const { source } = emitted(deck([page]))
    expect(source).toContain('[main:\n  [col:\n    - Kelp\n  ]\n  [col:\n    - Coral\n  ]\n]')
  })

  it('IO-021: stacked body areas stay one body, top to bottom', () => {
    const page = slide([
      ['body', [para('Lower')], { x: 5, y: 60, w: 90, h: 20 }],
      ['body', [para('Upper')], { x: 5, y: 25, w: 90, h: 30 }],
    ])
    expect(plan(page).slots).toEqual([{ name: 'main', elements: [para('Upper'), para('Lower')] }])
  })

  it('IO-021: a title and a picture placeholder put the picture in the body', () => {
    const page = slide([
      ['title', [heading('The Reef')]],
      ['picture', [image]],
    ])
    expect(plan(page)).toEqual({
      slots: [
        { name: 'title', elements: [para('The Reef')] },
        { name: 'main', elements: [image] },
      ],
      flow: [],
    })
    const { source, assets } = emitted(deck([page]))
    expect(source).toContain('[title: The Reef]\n\n[main:\n  ![A reef](assets/reef.png)\n]')
    expect([...assets.keys()]).toEqual(['assets/reef.png'])
  })

  it('IO-021: a section header is a section opener, its text the subtitle', () => {
    const page = slide(
      [
        ['title', [heading('Part Two')]],
        ['body', [para('Night surveys')]],
      ],
      { sourceLayout: 'secHead' },
    )
    expect(plan(page)).toEqual({
      layout: 'section',
      slots: [
        { name: 'title', elements: [para('Part Two')] },
        { name: 'subtitle', elements: [para('Night surveys')] },
      ],
      flow: [],
    })
  })

  it('IO-021: below the threshold the page flows as read, with a layout warning', () => {
    const tangled = slide([
      ['title', [heading('Overlaps')]],
      ['body', [para('One')], { x: 5, y: 25, w: 60, h: 60 }],
      ['body', [para('Two')], { x: 30, y: 40, w: 60, h: 40 }],
    ])
    const unplaced = slide([
      ['body', [para('One')]],
      ['body', [para('Two')]],
    ])
    const twoTitles = slide([
      ['title', [heading('First')]],
      ['title', [heading('Second')]],
    ])
    for (const [page, reason, code] of [
      [tangled, 'overlap', 'layout-tangled-areas'],
      [unplaced, 'places', 'layout-unplaced-areas'],
      [twoTitles, 'several title', 'layout-repeated-headings'],
    ] as const) {
      const planned = plan(page)
      expect(planned.layout).toBeUndefined()
      expect(planned.slots).toEqual([])
      expect(planned.flow).toEqual(page.elements)
      expect(planned.warnings).toEqual([
        expect.objectContaining({
          kind: 'layout',
          code,
          page: 1,
          summary: expect.stringContaining(reason),
        }),
      ])
    }
    const { source, warnings } = emitted(deck([tangled]))
    expect(source).toContain('# Overlaps\n\nOne\n\nTwo')
    expect(warnings.map((warning) => warning.kind)).toEqual(['layout'])
    expect(PLAN_THRESHOLD).toBeGreaterThan(0.4)
  })

  it('IO-021: pages without placeholders, or whose reader named their slots, are left as read', () => {
    const free = slide([['free', [box]]])
    expect(plan(free)).toEqual(flowOnly(free, { page: 1, deck: deck([free]) }))
    const named: ImportedSlide = {
      ...slide([['title', [heading('Kept')]]]),
      slots: [{ name: 'title', elements: [para('Given')] }],
    }
    expect(plan(named)).toEqual(flowOnly(named, { page: 1, deck: deck([named]) }))
    // Runs that do not fit the page's elements are not trusted.
    const broken: ImportedSlide = {
      elements: [para('Only')],
      placeholders: [{ role: 'title', start: 0, count: 2 }],
    }
    expect(plan(broken)).toEqual({ slots: [], flow: [para('Only')] })
  })

  it('IO-021: the same deck always gives the same plans', () => {
    const page = slide([
      ['title', [heading('Again')]],
      ['body', [para('B')], { x: 50, y: 25, w: 40, h: 60 }],
      ['body', [para('A')], { x: 5, y: 25, w: 40, h: 60 }],
    ])
    const once = emitted(deck([page])).source
    expect(emitted(deck([page])).source).toBe(once)
    expect(once).toContain('[col:\n    A\n  ]\n  [col:\n    B\n  ]')
  })

  it('IO-021: only presentations are planned; Markdown and its dialects keep their own flow', () => {
    const page = slide([['title', [heading('Kept as read')]]])
    for (const id of ['markdown', 'marp', 'slidev', 'quarto']) {
      const text = deck([page], { format: { id } })
      expect(slotInferenceFor(text)).toBe(flowOnly)
      expect(emitKoma(text, { inferSlots: slotInferenceFor(text) }).source).toBe(
        emitKoma(text).source,
      )
    }
    expect(slotInferenceFor(deck([page], { format: { id: 'odp' } }))).toBe(planSlots)
  })
})
