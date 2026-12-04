import { describe, expect, it } from 'vitest'
import { readWritten } from '../text'
import { nodes, text } from '../tree'
import { scanLines } from './lines'

const must = <T>(value: T | undefined): T => {
  if (value === undefined) throw new Error('Missing expected page')
  return value
}

describe('LANG-002, LANG-003: document YAML and Slidev-style pages', () => {
  it('keeps document and first-page settings distinct', () => {
    const read = readWritten(
      '===\ntitle: Deck\n===\n+++\n---\nlayout: cover\nid: first\n---\n[title: A]\n',
    )
    expect(read.settings.title).toBe('Deck')
    const pages = nodes(read.tree)
    expect(pages).toHaveLength(1)
    expect(text(must(pages[0]), 'layout')).toBe('cover')
    expect(text(must(pages[0]), 'id')).toBe('first')
  })
  it('accepts document settings only, page settings only, or neither', () => {
    for (const source of [
      '===\ntitle: Deck\n===\n[title: A]\n',
      '+++\n---\nlayout: cover\n---\n[title: A]\n',
      '[title: A]\n',
    ])
      expect(nodes(readWritten(source).tree)).toHaveLength(1)
  })
  it('the page settings opener starts a page and its closer does not', () => {
    const source = '[title: First]\n\n+++\n---\nlayout: section\n---\n[title: Second]\n'
    const read = readWritten(source)
    expect(nodes(read.tree)).toHaveLength(2)
    expect(text(must(nodes(read.tree)[1]), 'layout')).toBe('section')
    expect(scanLines(source).lines.filter((line) => line.kind === 'page')).toHaveLength(1)
  })
  it('recognizes blank or EOF after a separator as no page settings', () => {
    expect(nodes(readWritten('[title: A]\n+++\n\n[title: B]\n').tree)).toHaveLength(2)
    expect(nodes(readWritten('[title: A]\n+++').tree)).toHaveLength(2)
  })
  it('recovers a missing blank before a Koma element, without consuming later pages', () => {
    const source = '[title: First]\n+++\n[main:\n  Text\n]\n+++\n[title: Third]\n'
    const read = readWritten(source)
    expect(nodes(read.tree)).toHaveLength(3)
    expect(read.findings).toEqual([])
    expect(scanLines(source).lines.filter((line) => line.kind === 'open')).toHaveLength(1)
  })
  it('still reads YAML mapping blocks and does not treat YAML sequences as Koma', () => {
    const source =
      '+++\n---\nlayout: cover\n---\n[title: One]\n+++\n---\n[one, two]\n---\n[title: Two]\n'
    const read = readWritten(source)
    expect(nodes(read.tree)).toHaveLength(2)
    expect(text(must(nodes(read.tree)[0]), 'layout')).toBe('cover')
    expect(read.findings.some((finding) => finding.code === 'bad-yaml')).toBe(true)
  })
  it('accepts three or more delimiter characters and reserves text after them', () => {
    const source =
      '==== Deck ====\ntitle: A\n====\n+++ Page one ---\n\n[title: One]\n++++ Page two ----\n---\nlayout: section\n-----\n[title: Two]\n'
    const read = readWritten(source)
    expect(read.settings.title).toBe('A')
    expect(nodes(read.tree)).toHaveLength(2)
    expect(text(must(nodes(read.tree)[1]), 'layout')).toBe('section')
    expect(read.findings.map((f) => f.code)).toEqual([
      'delimiter-text-reserved',
      'delimiter-text-reserved',
      'delimiter-text-reserved',
    ])
  })
  it('reports an unclosed settings block without losing source', () => {
    const source = '[title: A]\n+++\n---\nlayout: cover\n'
    expect(readWritten(source).findings.some((f) => f.code === 'unclosed-settings')).toBe(true)
  })
  it('confines unclosed elements to their page and allows a structurally indented rule', () => {
    const read = readWritten('[main:\n  A\n+++\n\n[title: Next]\n')
    expect(nodes(read.tree)).toHaveLength(2)
    expect(read.findings.some((f) => f.code === 'unclosed-element')).toBe(true)
    expect(
      scanLines('[main:\n  Before\n\n  ---\n\n  After\n]\n').lines.some(
        (line) => line.kind === 'page',
      ),
    ).toBe(false)
  })
  it('does not treat code fences or notes as page boundaries', () => {
    const source = '[main:\n  ```\n---\n  ```\n]\n"""\n---\n"""\n+++\n\n[title: Next]\n'
    expect(nodes(readWritten(source).tree)).toHaveLength(2)
    expect(scanLines(source).lines.filter((line) => line.kind === 'page')).toHaveLength(1)
  })
})

describe('LANG-003: immediately recognizable page content and incomplete settings', () => {
  it.each([
    ['element', '[title: First]\n'],
    ['css', '===\ncss: |\n  page { color: red }\n===\n[title: First]\n'],
    ['comment', '; page note\n[title: First]\n'],
    ['notes', '"""\nSpeak\n"""\n[title: First]\n'],
    ['fenced content', '```txt\nexample\n```\n[title: First]\n'],
  ])('recognizes %s without a separating blank', (_name, content) => {
    const source = `[title: Before]
+++
${content}+++\n\n[title: After]\n`
    const read = readWritten(source)
    expect(nodes(read.tree)).toHaveLength(3)
    expect(read.findings.some((f) => f.code === 'bad-yaml' || f.code === 'unclosed-settings')).toBe(
      false,
    )
  })
  it('preserves YAML string keys, comments and complex key diagnostics', () => {
    const source =
      '---\n# comment\n:foo: value\n"quoted key": value\n; unknown: value\n---\n[title: A]\n'
    const read = readWritten(source)
    expect(nodes(read.tree)).toHaveLength(1)
    expect(read.findings.filter((f) => f.code === 'unknown-setting').map((f) => f.detail)).toEqual([
      ':foo',
      'quoted key',
      '; unknown',
    ])
    expect(read.findings.some((f) => f.code === 'bad-yaml')).toBe(false)
    for (const key of ['[foo]: value', '[link]: https://example.invalid']) {
      const input = `+++
---
${key}\n---\n\n[title: A]\n`
      const result = readWritten(input)
      expect(nodes(result.tree)).toHaveLength(1)
      expect(result.findings.map((f) => f.code)).toContain('bad-yaml')
    }
  })
  it('keeps incomplete YAML up to the next page break instead of guessing where it ends', () => {
    const source =
      '[title: Zero]\n+++\n---\nlayout: cover\n[title: First]\n+++\n\n[title: Second]\n'
    const read = readWritten(source)
    expect(nodes(read.tree)).toHaveLength(3)
    expect(read.findings.map((f) => f.code)).toContain('unclosed-settings')
    const blocks = scanLines(source).lines.filter((line) => line.kind === 'blocked')
    expect(
      blocks[0]?.kind === 'blocked' && source.slice(blocks[0].block.from, blocks[0].block.to),
    ).toBe('---\nlayout: cover\n[title: First]\n')
  })
  it('keeps an incomplete comment-like YAML key as settings, not a Koma comment', () => {
    const source = '---\n; future: [\n'
    const read = readWritten(source)
    expect(read.findings.map((finding) => finding.code)).toContain('unclosed-settings')
    expect(scanLines(source).lines.some((line) => line.kind === 'comment')).toBe(false)
  })
  it('protects Koma-like lines in YAML block scalars and flow values', () => {
    const source =
      '+++\n---\nfuture: |\n  [title: not a Koma]\nflow: [one,\n  "[main: also not a Koma]"]\n---\n[title: Real]\n'
    const lines = scanLines(source).lines
    expect(lines.filter((line) => line.kind === 'page')).toHaveLength(1)
    expect(lines.filter((line) => line.kind === 'one')).toHaveLength(1)
    expect(
      readWritten(source).findings.some((finding) => finding.code === 'unclosed-settings'),
    ).toBe(false)
  })
  it.each(['layout: "cover', 'layout: [cover'])(
    'recovers after an unfinished YAML value: %s',
    (unfinished) => {
      const source = `[title: Zero]
+++
---
${unfinished}
[title: First]
+++

[title: Second]
`
      const read = readWritten(source)
      expect(nodes(read.tree)).toHaveLength(3)
      expect(read.findings.map((finding) => finding.code)).toContain('unclosed-settings')
      expect(scanLines(source).lines.filter((line) => line.kind === 'one')).toHaveLength(2)
    },
  )
  it.each(['layout: "cover', 'layout: [cover'])(
    'does not borrow the next page marker after an unfinished YAML value: %s',
    (unfinished) => {
      const source = `[title: Zero]
+++
---
${unfinished}\n+++\n\n[title: Second]\n`
      const read = readWritten(source)
      expect(nodes(read.tree)).toHaveLength(3)
      expect(read.findings.map((finding) => finding.code)).toContain('unclosed-settings')
    },
  )
  it('keeps a valid multiline root flow mapping even if its content resembles Koma', () => {
    const source = '+++\n---\n{future: [\n[title: B]\n]}\n---\n[title: Real]\n'
    const read = readWritten(source)
    expect(read.findings.some((finding) => finding.code === 'unclosed-settings')).toBe(false)
    expect(scanLines(source).lines.filter((line) => line.kind === 'one')).toHaveLength(1)
  })
  it('does not close a root flow value using tokens beyond a page marker', () => {
    const source =
      '[title: Zero]\n+++\n---\n{future: [\n[title: First]\n+++\n[title: Second]\n]}\n+++\n[title: Third]\n'
    const read = readWritten(source)
    expect(nodes(read.tree)).toHaveLength(4)
    expect(read.findings.map((finding) => finding.code)).toContain('unclosed-settings')
    expect(scanLines(source).lines.filter((line) => line.kind === 'one')).toHaveLength(3)
  })
})
