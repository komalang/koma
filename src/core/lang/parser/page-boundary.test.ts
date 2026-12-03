import { describe, expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../format'
import { readText } from '../text'
import { nodes, pages, text } from '../tree'

describe('LANG-003: explicit page boundaries', () => {
  it('contains an unclosed element within its page even if a later page contains a closer', () => {
    const source = '[title: First]\n[main:\n  Alpha\n+++\n\n[title: Next]\n[main:\n  Beta\n]\n]\n'
    const { tree, findings } = readText(source)
    expect(pages(tree)).toHaveLength(2)
    expect(findings.map((f) => f.code)).toContain('unclosed-element')
    expect(findings.map((f) => f.code)).toContain('stray-close-line')
    const second = pages(tree)[1]
    expect(second && nodes(second).some((node) => text(node, 'role') === 'title')).toBe(true)
  })

  it('preserves Markdown rules and quoted page markers in opaque blocks', () => {
    const source =
      '[main:\n  Alpha\n\n  ---\n\n  Beta\n  ```text\n---\n  ```\n]\n+++\n\n[title: Next]\n'
    const { tree, findings } = readText(source)
    expect(pages(tree)).toHaveLength(2)
    expect(findings.map((f) => f.code)).not.toContain('unclosed-element')
  })

  it('accepts decorated and consecutive separators and page settings', () => {
    const source =
      '+++ First ---\n---\nlayout: cover\n---\n[title: One]\n+++\n\n+++\n\n[title: Three]\n'
    expect(pages(readText(source).tree)).toHaveLength(3)
  })
  it('keeps the damaged page intact while formatting the next page', () => {
    const source = '[main:\nLost\n+++\n\n[main:\nNext\n]\n'
    const result = applyChanges(source, formatKoma(source).changes)
    expect(result.startsWith('[main:\nLost\n')).toBe(true)
    expect(result).toContain('[main:\n  Next\n]')
    expect(pages(readText(result).tree)).toHaveLength(2)
    expect(applyChanges(result, formatKoma(result).changes)).toBe(result)
  })
  it('treats unindented dashes followed by a blank as a page marker', () => {
    expect(pages(readText('[title: First]\n+++\n\n[title: Second]\n').tree)).toHaveLength(2)
  })

  it('keeps page-like lines inside closed notes and CSS comments', () => {
    const source =
      '===\ncss: |\n  /*\n  ---\n  */\n  .koma {color:red}\n===\n[title: First]\n"""\n---\n"""\n+++\n\n[title: Next]\n'
    const { tree, findings } = readText(source)
    expect(pages(tree)).toHaveLength(2)
    expect(findings.filter((f) => f.level === 'error')).toEqual([])
    expect(text(tree, 'css')).toContain('---')
  })

  it('keeps a boundary-looking line inside a closed YAML quoted scalar', () => {
    const source = '===\ntitle: "Long\n---\nname"\n===\n[title: First]\n+++\n\n[title: Next]\n'
    const { tree, findings } = readText(source)
    expect(pages(tree)).toHaveLength(2)
    expect(findings.map((f) => f.code)).not.toContain('unclosed-settings')
  })

  it('ends unclosed YAML at a +++ line even inside a quoted scalar', () => {
    // The deck settings stop at +++; what follows is the first page.
    const source = '===\ntitle: "Long\n+++\n\nname"\n===\n[title: First]\n'
    const { tree, findings } = readText(source)
    expect(pages(tree)).toHaveLength(1)
    expect(findings.map((f) => f.code)).toContain('unclosed-settings')
  })

  it.each([
    'title: &label "Long\n---\n\nname"',
    'title: !!str "Long\n---\n\nname"',
    'future: [\n  a, "Long\n---\nname"\n]',
    'future: [\n  a,\n---\n]',
  ])('preserves boundary-looking data in YAML properties and flow collections', (yaml) => {
    const source = `===\n${yaml}
===
[title: First]
+++

[title: Next]
`
    const { tree, findings } = readText(source)
    expect(pages(tree)).toHaveLength(2)
    expect(findings.map((f) => f.code)).not.toContain('unclosed-settings')
  })

  it.each(['|\n  "quoted words', '>\n  [unfinished text', "|-\n  'unfinished"])(
    'does not interpret YAML block scalar content as delimiter syntax',
    (value) => {
      const source = `===\nfuture: ${value}
===
[title: First]
+++

[title: Next]
`
      const { tree, findings } = readText(source)
      expect(pages(tree)).toHaveLength(2)
      expect(findings.map((f) => f.code)).not.toContain('unclosed-settings')
    },
  )

  it('does not mistake an apostrophe in a plain YAML value for an open quote', () => {
    const source = "===\ntitle: Person's notes\n+++\n\n[title: Next]\n"
    const { tree, findings } = readText(source)
    expect(pages(tree)).toHaveLength(1)
    expect(findings.map((f) => f.code)).toContain('unclosed-settings')
  })

  it.each(["rock-'n-roll", "hello:'world", "foo - 'bar"])(
    'does not start a quoted YAML scalar in the middle of plain value %s',
    (value) => {
      const source = `===\ntitle: ${value}
===
[title: First]
+++

[title: Next]
`
      const { tree, findings } = readText(source)
      expect(pages(tree)).toHaveLength(2)
      expect(findings.map((f) => f.code)).not.toContain('unclosed-settings')
    },
  )

  it('recovers at the page boundary when a YAML quote and its block never close', () => {
    const source = '===\ntitle: "unfinished\n+++\n\n[title: Next]\n'
    const { tree, findings } = readText(source)
    expect(pages(tree)).toHaveLength(1)
    expect(findings.map((f) => f.code)).toContain('unclosed-settings')
    const first = pages(tree)[0]
    expect(first && nodes(first).some((n) => text(n, 'role') === 'title')).toBe(true)
  })

  it('keeps a page marker inside an unfinished code fence and reports the fence', () => {
    const source = '[main:\n```text\n---\n[title: Still code]\n'
    const { tree, findings } = readText(source)
    expect(pages(tree)).toHaveLength(1)
    expect(findings.map((f) => f.code)).toContain('unclosed-fence')
  })

  it('recovers at a boundary with BOM and CRLF without changing the source', () => {
    const source = '﻿[main:\r\n  Lost\r\n+++\r\n---\r\nlayout: cover\r\n---\r\n[title: Next]\r\n'
    const { tree, findings } = readText(source)
    expect(pages(tree)).toHaveLength(2)
    expect(findings.map((f) => f.code)).toContain('unclosed-element')
    const next = pages(tree)[1]
    expect(next && text(next, 'layout')).toBe('cover')
  })
})
