import { describe, expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../lang/format'
import { SLOT_NAMES } from '../lang/parser/tag'
import { readText, readWritten } from '../lang/text'
import { type Node, nodes, pages, text, walk } from '../lang/tree'
import { resolvePage } from './koma-meaning'

const required = (node: Node | undefined): Node => {
  if (!node) throw new Error('Expected a parsed node')
  return node
}

describe('label slot', () => {
  it('LYT-013, LANG-007, LANG-010, LANG-017: label is the public slot and role on every layout; section remains a layout', () => {
    expect(SLOT_NAMES.has('label')).toBe(true)
    expect(SLOT_NAMES.has('section')).toBe(false)
    for (const layout of ['cover', 'section', 'content']) {
      const source = `+++

---
layout: ${layout}
---

[label: Topic / 話題]
[title: A title]
`
      const read = readText(source)
      const page = required(pages(read.tree)[0])
      const label = required(nodes(page).find((node) => text(node, 'name') === 'label'))
      expect(text(page, 'layout')).toBe(layout)
      expect(resolvePage(page).parts.get(label)).toBe('label')
      expect(resolvePage(page).heading).toContain(label)
      expect(read.findings).toEqual([])
      expect(applyChanges(source, formatKoma(source).changes)).toBe(source)
    }
  })

  it('LANG-007, LANG-019: retired bare section is diagnosed and remains literal source, never an alias', () => {
    const source = '[section:  Keep 😀 *words*  ]  \r\n[section:\r\nOld content\r\n]\r\n'
    const read = readWritten(source)
    expect(
      nodes(required(pages(read.tree)[0])).some((node) => text(node, 'role') === 'label'),
    ).toBe(false)
    const custom: Node[] = []
    walk(read.tree, (node) => {
      if (text(node, 'name') === 'section') custom.push(node)
    })
    expect(custom).toHaveLength(2)
  })

  it('LANG-006, LANG-017: unknown named boxes and written roles keep their identity without gaining label meaning', () => {
    const source =
      '[section #section .card x=10% y=20%:\n  Preserved\n]\n[box role=section x=0 y=0:\n  Explicit\n]\n'
    const read = readWritten(source)
    const page = required(pages(read.tree)[0])
    expect([...resolvePage(page).parts.values()]).not.toContain('label')
    expect([...resolvePage(page).parts.values()]).not.toContain('section')
    expect(text(required(nodes(page)[0]), 'name')).toBe('section')
    expect(text(required(nodes(page)[0]), 'id')).toBe('section')
    expect(applyChanges(source, formatKoma(source).changes)).toBe(source)
  })
})
