import { describe, expect, it } from 'vitest'
import { readText as readParsed, readWritten, resolve as resolveParsed } from '../../text'
import { attr, type Node, nodes, pages, text, textOf, walk } from '../../tree'
import { resolvedSlotFrames, slotsForPageLayout } from '../slot-placement'
import type { CustomKomaLayouts } from './koma-layouts'

const layouts: CustomKomaLayouts = {
  dashboard: { title: [4, 5, 92, 10], 'lab-metric': [4, 25, 42, 55], main: [52, 25, 44, 55] },
}
const tags = JSON.parse('{"lab-metric":{"extends":"box"},"constructor":{"extends":"box"}}')
const readText = (source: string, context?: CustomKomaLayouts) =>
  readParsed(source, context, context ? tags : undefined)
const resolve = (read: ReturnType<typeof readWritten>, context?: CustomKomaLayouts) =>
  resolveParsed(read, context, context ? tags : undefined)
// The first page's settings need no leading +++ (LANG-020).
const source = (body: string, name = 'dashboard') => `---\nlayout: ${name}\n---\n${body}\n`
const pageOf = (read: ReturnType<typeof readText>) => {
  const page = pages(read.tree)[0]
  if (!page) throw Error('Missing fixture page')
  return page
}
const named = (page: Node, name: string) => nodes(page).filter((n) => text(n, 'name') === name)
const geometry = (n: Node | undefined) => n && ['x', 'y', 'w', 'h'].map((k) => attr(n, k))
const pct = (values: readonly number[]) => values.map((n) => ({ type: 'length', unit: '%', n }))
const written = (root: Node) => {
  const out: unknown[] = []
  walk(root, (n) => {
    if (n.src && text(n, 'role') !== 'page')
      out.push([n.src, text(n, 'name'), text(n, 'id'), text(n, 'class'), textOf(n)])
    return undefined
  })
  return out.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
}

/** An entry of `written` for an element whose unknown `name` is set aside (LANG-006). */
const unnamed = (entry: unknown, name: string) => {
  const [src, written, ...rest] = entry as unknown[]
  return written === name ? [src, undefined, ...rest] : entry
}

describe('explicit custom Koma layout context', () => {
  it('LANG-010, LANG-014: only known theme fields missing from the chosen layout are diagnosed without moving flow', () => {
    const definitions = {
      ...layouts,
      plain: { title: [5, 5, 90, 10] as const, main: [5, 25, 90, 60] as const },
    }
    const src = source(
      '[box: Before]\n[lab-metric #first .a: ![Chart](chart.svg)]\n[unregistered: Ordinary custom content]\n[lab-metric #second .b x=10%: Positioned]\n[box: After]',
      'plain',
    )
    const read = readText(src, definitions)
    const otherwiseSame = readText(src, { plain: definitions.plain })
    expect(read.findings.filter((f) => f.code === 'unknown-tag').map((f) => f.detail)).toEqual([
      'unregistered',
    ])
    expect(
      otherwiseSame.findings.filter((f) => f.code === 'unknown-tag').map((f) => f.detail),
    ).toEqual(['unregistered'])
    // LANG-006: the unknown element is drawn as a plain box: written as it is, with no name.
    expect(written(read.tree)).toEqual(
      written(readWritten(src).tree).map((entry) => unnamed(entry, 'unregistered')),
    )
    expect(read.findings.filter((f) => f.code !== 'unknown-tag')).toEqual([
      { level: 'warning', code: 'slot-not-in-layout', line: 5, detail: 'plain>lab-metric' },
      { level: 'warning', code: 'slot-not-in-layout', line: 7, detail: 'plain>lab-metric' },
    ])
    expect(
      otherwiseSame.findings
        .filter((finding) => finding.code === 'unknown-tag')
        .map((f) => f.detail),
    ).toEqual(['unregistered'])
    const explicit = readText(
      source(
        '[main:\n  [lab-metric: Nested content]\n]\n[box x=2%:\n  [lab-metric: More nested content]\n]',
        'plain',
      ),
      definitions,
    )
    expect(explicit.findings).toEqual([])
  })

  it('LANG-010: prototype names resolve only as own checked definitions', () => {
    for (const name of ['constructor', 'toString', '__proto__']) {
      const definitions: CustomKomaLayouts = JSON.parse(`{"${name}":{"constructor":[1,2,30,40]}}`)
      const read = readText(source('[box slot=constructor: Field]', name), definitions)
      expect(text(pageOf(read), 'layout')).toBe(name)
      expect(
        geometry(nodes(pageOf(read)).find((node) => text(node, 'slot') === 'constructor')),
      ).toEqual(pct([1, 2, 30, 40]))
      expect(read.findings).toEqual([])
      expect(slotsForPageLayout(name)).toEqual([])
      expect(resolvedSlotFrames(name, new Set())).toEqual(resolvedSlotFrames('content', new Set()))
    }
    const inherited: CustomKomaLayouts = Object.create(layouts)
    expect(
      readText(source('[title: T]'), inherited).findings.some((f) => f.code === 'unknown-layout'),
    ).toBe(true)
  })

  it('LANG-010, LANG-014: injected theme frames redefine built-in roles without copying sample content', () => {
    for (const name of ['cover', 'section', 'content']) {
      const src = source(
        '[title #actual .a x=12px: Actual title]\n[title #second .b: Another title]\n[main: ![Actual chart](actual.svg)]',
        name,
      )
      const definitions = {
        [name]: { title: [1, 2, 30, 40] as const, main: [40, 45, 50, 50] as const },
      }
      const raw = readWritten(src)
      const read = readText(src, definitions)
      const page = pageOf(read)
      expect(text(page, 'layout')).toBe(name)
      expect(written(read.tree)).toEqual(written(raw.tree))
      expect(nodes(page).map((n) => text(n, 'id') ?? text(n, 'name'))).toEqual([
        'actual',
        'second',
        'main',
      ])
      expect(geometry(named(page, 'title')[0])).toEqual([
        { type: 'length', n: 12, unit: 'px' },
        ...pct([2, 30, 40]),
      ])
      expect(geometry(named(page, 'title')[1])).toEqual(pct([1, 2, 30, 40]))
      expect(geometry(named(page, 'main')[0])).toEqual(pct([40, 45, 50, 50]))
      expect(read.findings.map((f) => f.code)).toEqual(['duplicate-slot'])
      expect(slotsForPageLayout(name, definitions)).toEqual(['title', 'main'])
      expect(resolvedSlotFrames(name, new Set(), false, definitions)).toEqual(definitions[name])
      expect(geometry(named(pageOf(readText(src)), 'main')[0])).not.toEqual(pct([40, 45, 50, 50]))
    }
  })

  it('LANG-010, LANG-014: places canonical and custom fields without changing written syntax or ranges', () => {
    const src = source(
      '[lab-metric #count .card: ![A fictional chart](chart.svg)]\n[title: Results]\n[main: Context]',
    )
    const raw = readWritten(src)
    const snapshot = structuredClone(raw)
    const resolved = readText(src, layouts)
    expect(raw).toEqual(snapshot)
    expect(resolve(structuredClone(raw), layouts)).toEqual(resolved)
    expect(written(resolved.tree)).toEqual(written(raw.tree))
    const page = pageOf(resolved)
    expect(nodes(page).map((n) => text(n, 'name'))).toEqual(['lab-metric', 'title', 'main'])
    expect(geometry(named(page, 'lab-metric')[0])).toEqual(pct([4, 25, 42, 55]))
    expect(geometry(named(page, 'title')[0])).toEqual(pct([4, 5, 92, 10]))
    expect(resolved.findings).toEqual([])
    expect(textOf(page)).toContain('Context')
    expect(named(page, 'lab-metric')[0]?.head).toBe('container')
    expect(text(named(page, 'lab-metric')[0] as Node, 'role')).toBe('slot')
  })

  it('LANG-010: frame and slot-name APIs use explicit custom definitions and retain built-ins', () => {
    expect(slotsForPageLayout('dashboard', layouts)).toEqual(['title', 'lab-metric', 'main'])
    expect(resolvedSlotFrames('dashboard', new Set(['lab-metric']), false, layouts)).toEqual(
      layouts.dashboard,
    )
    expect(resolvedSlotFrames('content', new Set(), false, layouts)).toEqual(
      resolvedSlotFrames('content', new Set()),
    )
    const inherited = readText('===\nlayout: dashboard\n===\n[lab-metric: A]\n', layouts)
    expect(text(pageOf(inherited), 'layout')).toBe('dashboard')
    expect(geometry(named(pageOf(inherited), 'lab-metric')[0])).toEqual(pct([4, 25, 42, 55]))
  })

  it('LANG-014: explicit full and partial geometry override layout defaults independently', () => {
    const page = pageOf(
      readText(
        source('[lab-metric x=12px w=20%: Partial]\n[title x=1% y=2% w=3% h=4%: Full]'),
        layouts,
      ),
    )
    expect(geometry(named(page, 'lab-metric')[0])).toEqual([
      { type: 'length', unit: 'px', n: 12 },
      ...pct([25, 20, 55]),
    ])
    expect(geometry(named(page, 'title')[0])).toEqual(pct([1, 2, 3, 4]))
  })

  it('LANG-007: repeated custom fields retain every source owner, id and class and are diagnosed', () => {
    const read = readText(
      source('[lab-metric #one .a: First]\n[title: T]\n[lab-metric #two .b: Second]'),
      layouts,
    )
    const page = pageOf(read)
    expect(nodes(page).map((n) => text(n, 'name'))).toEqual(['lab-metric', 'title', 'lab-metric'])
    expect(
      named(page, 'lab-metric').map((n) => [text(n, 'id'), text(n, 'class'), textOf(n)]),
    ).toEqual([
      ['one', 'a', 'First'],
      ['two', 'b', 'Second'],
    ])
    expect(read.findings.filter((f) => f.code === 'duplicate-slot')).toEqual([
      { level: 'warning', code: 'duplicate-slot', line: 6, detail: 'lab-metric' },
    ])
  })

  it('LANG-010: matches the full field name, never an id, class, case variant or prefix', () => {
    const read = readText(
      source(
        '[lab-metric #first .a: Matched]\n[metric2 x=2%: Prefix]\n[Metric x=3%: Case]\n[box #lab-metric .lab-metric x=4%: Free]',
      ),
      layouts,
    )
    const page = pageOf(read)
    expect(geometry(named(page, 'lab-metric')[0])).toEqual(pct([4, 25, 42, 55]))
    for (const name of ['metric2', 'Metric']) {
      expect(named(page, name)).toEqual([])
      expect(read.findings).toContainEqual(
        expect.objectContaining({ code: 'unknown-tag', detail: name }),
      )
    }
    const free = nodes(page).find((n) => text(n, 'id') === 'lab-metric')
    expect(free && attr(free, 'y')).toBeUndefined()
  })

  it('LANG-010: absent or unknown context preserves content and the existing unknown-layout warning', () => {
    const src = source('[title: T]\n[lab-metric: ![Chart](chart.svg)]')
    for (const context of [undefined, { another: { 'lab-metric': [1, 2, 3, 4] as const } }]) {
      const read = readText(src, context)
      expect(read.findings).toContainEqual({
        level: 'warning',
        code: 'unknown-layout',
        line: 1,
        detail: 'dashboard',
      })
      expect(text(pageOf(read), 'layout')).toBe('content')
      expect(written(read.tree)).toEqual(
        written(readWritten(src).tree).map((entry) =>
          context ? entry : unnamed(entry, 'lab-metric'),
        ),
      )
    }
  })

  it('LANG-010: a missing canonical slot keeps its content and existing missing-slot diagnostic', () => {
    const read = readText(source('[title: T]\n[lab-metric: A]'), {
      dashboard: { 'lab-metric': [1, 2, 3, 4] },
    })
    expect(read.findings).toContainEqual({
      level: 'warning',
      code: 'slot-not-in-layout',
      line: 4,
      detail: 'dashboard>title',
    })
    expect(textOf(pageOf(read))).toContain('T')
  })

  it('LANG-014: mixed generated flow stays intact and is diagnosed rather than reordered or duplicated', () => {
    const src = source('[box: Before]\n[lab-metric: ![Chart](chart.svg)]\n[box: After]\n[title: T]')
    const raw = readWritten(src)
    const read = readText(src, layouts)
    const flow = named(pageOf(read), 'page')[0]
    expect(flow?.src).toBeUndefined()
    expect(flow && nodes(flow).map(textOf)).toEqual(['Before', '', 'After'])
    expect(nodes(pageOf(read)).map((n) => text(n, 'name'))).toEqual(
      nodes(pageOf(raw)).map((n) => text(n, 'name')),
    )
    expect(written(read.tree)).toEqual(written(raw.tree))
    expect(read.findings.some((f) => f.code === 'custom-layout-unresolved')).toBe(true)
    expect(text(pageOf(read), 'layout')).toBe('content')
  })

  it('LANG-014: explicit body and nested fields remain in their authored parent and are diagnosed', () => {
    const src = source(
      '[main:\n  [lab-metric: In explicit body]\n]\n[box x=5%:\n  [lab-metric: In a box]\n]\n[lab-metric:\n  [lab-metric: In a field]\n]',
    )
    const raw = readWritten(src)
    const read = readText(src, layouts)
    expect(written(read.tree)).toEqual(written(raw.tree))
    const page = pageOf(read)
    expect(named(page, 'lab-metric')).toHaveLength(1)
    expect(named(named(page, 'main')[0] as Node, 'lab-metric').map(textOf)).toEqual([
      'In explicit body',
    ])
    expect(named(named(page, 'lab-metric')[0] as Node, 'lab-metric').map(textOf)).toEqual([
      'In a field',
    ])
    expect(read.findings.filter((f) => f.code === 'custom-layout-unresolved')).toHaveLength(3)
  })
})

it('does not treat a freely positioned built-in figure as a slot from another layout', () => {
  const definitions = {
    content: { title: [5, 5, 90, 10] as const, main: [5, 25, 90, 60] as const },
    illustration: { figure: [5, 20, 80, 70] as const },
  }
  const free = readParsed('[figure x=10% y=15% w=60%: ]\n', definitions)
  expect(free.findings.filter((finding) => finding.code === 'slot-not-in-layout')).toEqual([])
  const explicit = readParsed('[figure slot=figure x=10%: ]\n', definitions)
  expect(explicit.findings.some((finding) => finding.code === 'slot-not-in-layout')).toBe(true)
})
