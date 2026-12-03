import { describe, expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../format'
import { readText } from '../text'
import { type Node, nodes, text, walk } from '../tree'

const page = (source: string) => nodes(readText(source).tree)
const codes = (source: string) => readText(source).findings.map((f) => f.code as string)
describe('LANG-002, LANG-003, LANG-019, LANG-020: unambiguous scoped blocks', () => {
  it('=== holds document YAML; --- starts pages with optional page YAML', () => {
    const source =
      '===\ntitle: Test\n===\n+++\n---\nlayout: cover\n---\n[title: A]\n+++\n\n[title: B]\n'
    expect(readText(source).settings.title).toBe('Test')
    expect(page(source)).toHaveLength(2)
    expect(text(page(source)[0] as Node, 'layout')).toBe('cover')
    expect(codes(source)).toEqual([])
    expect(page('+++\n\n+++\n\n+++\n')).toHaveLength(3)
  })
  it('keeps CSS opaque and scoped to the document preamble', () => {
    const source =
      '===\ncss: |\n  .koma { color: red; }\n===\n+++\n\n[main:\n::: literal\n```css\n::: \n---\n===\n```\n]\n'
    const read = readText(source)
    expect(text(read.tree, 'css')).toContain('color: red')
    expect(page(source)).toHaveLength(1)
    expect(text(page(source)[0] as Node, 'css')).toBeUndefined()
    expect(codes(source)).toEqual([])
  })
  it('quarantines old headers, page CSS and unclosed blocks without swallowing the next page', () => {
    // A header written without its `---` is bare text: a box on its page, never a setting.
    const oldHeader = '+++\n\nlayout: cover\n+++\n\n[title: A]\n'
    expect(page(oldHeader)).toHaveLength(2)
    expect(text(page(oldHeader)[0] as Node, 'layout')).not.toBe('cover')
    const runs: Node[] = []
    walk(page(oldHeader)[0] as Node, (n) => {
      if (n.generated === 'unplaced-text') runs.push(n)
      return undefined
    })
    expect(runs).toHaveLength(1)
    // Pages have no CSS of their own: a page's ::: is set aside up to the next +++.
    const pageCss = '+++\n\n:::\n.koma {color:red}\n+++\n\n[title: B]\n'
    expect(codes(pageCss)).toEqual(['misplaced-scoped-block'])
    expect(page(pageCss)).toHaveLength(2)
    expect(text(readText(pageCss).tree, 'css')).toBeUndefined()
    expect(page(pageCss).map((p) => text(p, 'css'))).toEqual([undefined, undefined])
    // A `:::` block has no use; unclosed, it is set aside up to the next +++.
    const unclosed = ':::\n.koma {color:red}\n+++\n\n[title: B]\n'
    expect(codes(unclosed)).toEqual(['misplaced-scoped-block'])
    expect(page(unclosed)).toHaveLength(1)
    expect(text(page(unclosed)[0] as Node, 'css')).toBeUndefined()
  })
  it('does not infer scope from body markers and preserves protected payload/EOL', () => {
    const source =
      '===\r\ntitle: A  # keep\r\n===\r\n\r\n+++\r\n---\r\nlayout: content\r\n---\r\n[main:\r\n  hard break  \r\n\r\n  :::\r\n  ===\r\n]\r\n'
    expect(codes(source)).toEqual([])
    const once = applyChanges(source, formatKoma(source).changes)
    expect(once).toContain('  hard break  \r\n\r\n  :::\r\n  ===\r\n')
    expect(applyChanges(once, formatKoma(once).changes)).toBe(once)
  })
})
it('LANG-002, LANG-003, LANG-019: longer markers act alike; trailing text is kept and diagnosed', () => {
  const source =
    '==== Document settings ====\ntitle: Test\n================\n\n++++ Page one ----\n---\nlayout: cover\n-----\n[title: A]\n'
  expect(readText(source).findings.map((f) => `${f.line} ${f.code}`)).toEqual([
    '1 delimiter-text-reserved',
    '5 delimiter-text-reserved',
  ])
  expect(readText(source).settings.title).toBe('Test')
  expect(page(source)).toHaveLength(1)
  expect(text(page(source)[0] as Node, 'id')).toBeUndefined()
  expect(text(page(source)[0] as Node, 'layout')).toBe('cover')
  // Formatting makes every marker three characters long and keeps the reserved text.
  const formatted = applyChanges(source, formatKoma(source).changes)
  expect(formatted).toBe(
    '=== Document settings ====\ntitle: Test\n===\n\n+++ Page one ----\n\n---\nlayout: cover\n---\n\n[title: A]\n',
  )
  expect(applyChanges(formatted, formatKoma(formatted).changes)).toBe(formatted)
})
it('LANG-003, LANG-004, LANG-011: comments are comments in elements too, and the CSS value owns its markers', () => {
  const source =
    '; edit memo\r\n===\r\ntitle: Test # YAML\r\ncss: |\r\n  /*\r\n  ::: \r\n  ---\r\n  ===\r\n  */\r\n  .koma { color:red }\r\n===\r\n[main:\r\n  ; hidden body\r\n  ---\r\n  ===\r\n  ::: \r\n]\r\n"""\r\n; speaker note\r\n"""\r\n'
  expect(codes(source)).toEqual(['dashes-not-rule'])
  expect(JSON.stringify(readText(source).tree)).not.toContain('hidden body')
  expect(page(source)).toHaveLength(1)
  // YAML reads the block's line ends as LF.
  expect(text(readText(source).tree, 'css')).toContain('::: \n---\n===')
  expect(applyChanges(source, formatKoma(source).changes)).toContain(
    '  ; hidden body\r\n  ---\r\n  ===\r\n  ::: \r\n',
  )
})
