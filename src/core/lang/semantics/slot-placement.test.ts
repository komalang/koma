import { describe, expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../format'
import { readText, readWritten } from '../text'
import { attr, nodes, pages, text } from '../tree'
import {
  astrayKomaElement,
  PAGE_LAYOUT_FRAMES,
  resolvedSlotFrames,
  slotsForPageLayout,
} from './slot-placement'

describe('resolved slot frames', () => {
  it('LANG-010: fixed frames keep their values and insertion order without inventing optional slots', () => {
    for (const [name, fixed] of Object.entries(PAGE_LAYOUT_FRAMES)) {
      const frames = resolvedSlotFrames(name, new Set())
      expect(Object.entries(frames)).toEqual(Object.entries(fixed))
      expect(frames).not.toBe(fixed)
    }
    expect(resolvedSlotFrames('unknown', new Set())).toEqual(PAGE_LAYOUT_FRAMES.content)
  })

  it('LANG-007, LANG-010: cover optional slots share one ordered stack and omitted slots keep no room', () => {
    const present = new Set(['date', 'subtitle', 'affiliations', 'authors'])
    const frames = resolvedSlotFrames('cover', present)
    expect(Object.keys(frames)).toEqual([
      'label',
      'title',
      'subtitle',
      'authors',
      'affiliations',
      'date',
    ])
    expect(Object.entries(frames).slice(2)).toEqual([
      ['subtitle', [8, 48, 84, 12]],
      ['authors', [8, 72, 84, 5]],
      ['affiliations', [8, 77, 84, 6.5]],
      ['date', [8, 84.5, 84, 4.5]],
    ])
    expect(resolvedSlotFrames('cover', new Set(['subtitle', 'authors', 'date']))).toMatchObject({
      subtitle: [8, 48, 84, 12],
      authors: [8, 72, 84, 5],
      date: [8, 78, 84, 4.5],
    })
    expect([...present]).toEqual(['date', 'subtitle', 'affiliations', 'authors'])
    expect(resolvedSlotFrames('cover', new Set(['date'])).date).toEqual([8, 72, 84, 4.5])
    expect(resolvedSlotFrames('cover', new Set(['affiliations', 'date']))).toMatchObject({
      affiliations: [8, 72, 84, 6.5],
      date: [8, 79.5, 84, 4.5],
    })
  })

  it('LANG-025: logo clearance changes only intersecting slots and does not mutate later resolutions', () => {
    const before = JSON.stringify(PAGE_LAYOUT_FRAMES)
    const frames = resolvedSlotFrames('content', new Set(), true)
    expect(frames.label).toEqual([5, 5.19, 72, 2.87])
    expect(frames.title).toEqual([5, 9.17, 72, 7.78])
    expect(frames.subtitle).toEqual(PAGE_LAYOUT_FRAMES.content?.subtitle)
    expect(frames.body).toEqual(PAGE_LAYOUT_FRAMES.content?.body)
    expect(resolvedSlotFrames('cover', new Set(['authors']), true)).toEqual(
      resolvedSlotFrames('cover', new Set(['authors'])),
    )
    expect(JSON.stringify(PAGE_LAYOUT_FRAMES)).toBe(before)
    expect(resolvedSlotFrames('content', new Set())).toEqual(PAGE_LAYOUT_FRAMES.content)
  })

  it('LANG-025: theme layout headings reserve room for a logo without changing other slots', () => {
    const layouts = {
      content: {
        label: [6, 5, 88, 4],
        title: [6, 11, 88, 9],
        subtitle: [6, 23, 88, 7],
        body: [6, 35, 88, 51],
        right: [80, 8, 15, 6],
      },
    } as const
    const source = JSON.stringify(layouts)
    expect(resolvedSlotFrames('content', new Set(), true, layouts)).toEqual({
      label: [6, 5, 71, 4],
      title: [6, 11, 71, 9],
      subtitle: [6, 23, 88, 7],
      body: [6, 35, 88, 51],
      right: [80, 8, 15, 6],
    })
    expect(resolvedSlotFrames('content', new Set(), false, layouts)).toEqual(layouts.content)
    expect(JSON.stringify(layouts)).toBe(source)
  })

  it('LANG-010, LANG-025: every optional cover combination is the same frame used by the reader', () => {
    const optional = ['subtitle', 'subtitle', 'authors', 'affiliations', 'date']
    for (const logo of [false, true]) {
      for (let mask = 0; mask < 32; mask++) {
        const present = optional.filter((_, i) => mask & (1 << i))
        const source = `${logo ? '===\nlogo: mark.svg\nlogo-alt: Test\n===\n' : ''}---
layout: cover
---
[title: T]
${present.map((slot) => `[${slot}: Text]`).join('\n')}\n`
        const page = pages(readText(source).tree)[0]
        if (!page) throw new Error('Missing page')
        const frames = resolvedSlotFrames('cover', new Set(present), logo)
        for (const slot of ['title', ...present]) {
          const child = nodes(page).find((node) => text(node, 'name') === slot)
          if (!child) throw new Error(`Missing ${slot}`)
          expect(['x', 'y', 'w', 'h'].map((key) => attr(child, key))).toEqual(
            frames[slot]?.map((n) => ({ type: 'length', unit: '%', n })),
          )
        }
      }
    }
  })

  it('LANG-010, LANG-014: frame resolution does not replace explicit coordinates or written ranges', () => {
    const source = '===\nlayout: content\n===\n[title x=12px y=23%: Title]\n[subtitle: M]\n'
    const before = readText(source)
    const page = pages(before.tree)[0]
    if (!page) throw new Error('Missing page')
    const title = nodes(page).find((node) => text(node, 'name') === 'title')
    if (!title?.src) throw new Error('Missing title source')
    const snapshot = JSON.stringify(before)
    resolvedSlotFrames('content', new Set(['title', 'subtitle']), true)
    expect(JSON.stringify(before)).toBe(snapshot)
    expect(attr(title, 'x')).toEqual({ type: 'length', unit: 'px', n: 12 })
    expect(attr(title, 'y')).toEqual({ type: 'length', unit: '%', n: 23 })
    expect(source.slice(title.src.from, title.src.to)).toBe('[title x=12px y=23%: Title]')
  })
})

describe('canonical layout names', () => {
  it('LANG-010: the four basic layouts are registered, blank with no frames', () => {
    expect(Object.keys(PAGE_LAYOUT_FRAMES)).toEqual(['cover', 'section', 'content', 'blank'])
    expect(slotsForPageLayout('blank')).toEqual([])
  })
  for (const name of ['agenda', 'poster', 'content-long-message', 'unknown-example']) {
    it(`LANG-010, LANG-019: ${name} is diagnosed without rewriting original settings or text`, () => {
      for (const scope of ['deck', 'page']) {
        const head = scope === 'deck' ? '===' : '---'
        const source = `${head}\nlayout: '${name}'\n# Keep this comment.\n${head}\n[title: A 😀 title]\n`
        const raw = readWritten(source)
        const target = scope === 'deck' ? raw.tree : pages(raw.tree)[0]
        expect(target && text(target, 'layout')).toBe(name)
        const resolved = readText(source)
        expect(
          resolved.findings.some((f) => f.code === 'unknown-layout' && f.detail === name),
        ).toBe(true)
        const page = pages(resolved.tree)[0]
        if (!page) throw new Error('Missing page')
        expect(text(page, 'layout')).toBe('content')
        // Formatting adds only the one blank line after the closing settings line.
        const expected = source.replace(`${head}\n[title:`, `${head}\n\n[title:`)
        expect(applyChanges(source, formatKoma(source).changes)).toBe(expected)
      }
    })
  }
})

describe('astray elements', () => {
  it('BOX-001, LYT-005: only a slot without geometry that its layout lacks is drawn as astray', () => {
    const source =
      '---\nlayout: section\n---\n\n[label: Context]\n[title: Heading]\n[main:\n  Astray words.\n]\n[main x=5% y=80% w=90% h=10%: Placed]\n'
    const read = readText(source)
    const page = pages(read.tree)[0]
    if (!page) throw new Error('Missing page')
    const marked = nodes(page).filter((k) => astrayKomaElement(k))
    expect(marked.map((k) => k.line)).toEqual([7])
    expect(read.findings.filter((f) => f.code === 'slot-not-in-layout')).toHaveLength(2)
    for (const name of ['label', 'title'])
      expect(nodes(page).some((k) => text(k, 'name') === name && astrayKomaElement(k))).toBe(false)
  })
})
