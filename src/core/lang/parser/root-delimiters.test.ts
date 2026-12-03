import { describe, expect, it } from 'vitest'
import { directText, readThrough } from '../ast/read.test-util'
import { applyChanges, formatKoma } from '../format'
import { parseWithDiagnostics } from '../parser'
import { tokenize } from '../tokens'
import { nodes, pages, text } from '../tree'
import { scanLines } from './lines'

describe('LANG-002 LANG-003 LANG-020: distinct root delimiters', () => {
  it('separates pages with pluses without opening settings', () => {
    const source = '[title: First]\n+++++\n[title: Second]\n'
    const read = directText(source)
    expect(pages(read.tree)).toHaveLength(2)
    expect(read.findings.map((f) => f.code)).not.toContain('unclosed-settings')
    expect(
      scanLines(source)
        .lines.filter((l) => l.kind === 'page')
        .map((l) => l.text),
    ).toEqual(['+++++'])
  })
  it('reads page settings on the first page without an initial page break', () => {
    const source = '====\ntitle: Example\n====\n---\nlayout: section\n---\n[title: First]\n'
    const read = directText(source)
    expect(pages(read.tree)).toHaveLength(1)
    expect(text(required(pages(read.tree)[0]), 'layout')).toBe('section')
    expect(read.settings.title).toBe('Example')
    expect(readThrough(source).pages).toHaveLength(1)
  })
  it('does not infer page content from the next line of settings', () => {
    const source = '---\n[title: Not page content]\n+++\n[title: Recovered]\n'
    const read = directText(source)
    expect(read.findings.map((f) => f.code)).toContain('unclosed-settings')
    expect(
      pages(read.tree)
        .flatMap((p) => nodes(p))
        .filter((n) => text(n, 'role') === 'title'),
    ).toHaveLength(1)
  })
  it('says a --- after content as one line, not drawn, and reads what follows normally', () => {
    const source = '[title: First]\n---\nlayout: section\n---\n[title: Same page]\n'
    const read = directText(source)
    expect(pages(read.tree)).toHaveLength(1)
    const said = read.findings.filter((f) => f.code === 'misplaced-settings')
    expect(said.map((f) => [f.line, f.level])).toEqual([
      [2, 'error'],
      [4, 'error'],
    ])
    expect(text(required(pages(read.tree)[0]), 'layout')).not.toBe('section')
    // The lines between are not isolated: they are bare text, and the title after is read.
    const drawn = JSON.stringify(read.tree)
    expect(drawn).toContain('layout: section')
    expect(drawn).toContain('Same page')
    expect(drawn).not.toMatch(/"---"/)
    // Two fixes are offered, neither applied alone: a rule or a page break.
    const first = required(said[0])
    expect(first.fix).toBeUndefined()
    expect(first.options?.map((o) => applyChanges(source, [o]).split('\n')[1])).toEqual([
      '***',
      '+++',
    ])
    expect(first.hints).toEqual(['page-break'])
    expect(applyChanges(source, formatKoma(source).changes)).toBe(source)
  })
  it('keeps an element whole around a --- after content, which neither closes nor isolates', () => {
    for (const source of ['[box:\n---\n:::\n]', '[box:\n---\n]\n+++\n[title: Next]\n']) {
      const kinds = scanLines(source).lines.map((l) => l.kind)
      expect(kinds).toContain('open')
      expect(kinds).toContain('close')
      expect(kinds[1]).toBe('blocked')
      expect(directText(source).findings.map((f) => f.code)).toContain('misplaced-settings')
    }
  })
  it('reserves text after delimiters while keeping the page break', () => {
    const source = '[title: First]\n++++ reserved\n[title: Next]\n'
    const read = directText(source)
    expect(pages(read.tree)).toHaveLength(2)
    expect(read.findings.map((f) => f.code)).toContain('delimiter-text-reserved')
    expect(
      source.slice(required(scanLines(source).lines.find((l) => l.kind === 'page')).from),
    ).toBe('++++ reserved\n[title: Next]\n')
  })
  it('LANG-020, LANG-019: accepts one settings block per page and isolates a second one', () => {
    for (const source of [
      '+++\n---\nlayout: cover\n---\n---\nclass: big\n---\n[title: A]\n',
      '---\nlayout: cover\n---\n---\nclass: big\n---\n[title: A]\n',
    ]) {
      const read = directText(source)
      expect(read.findings.map((f) => f.code)).toContain('misplaced-settings')
      const page = required(pages(read.tree)[0])
      expect(text(page, 'layout')).toBe('cover')
      expect(text(page, 'class')).not.toBe('big')
      const formatted = applyChanges(source, formatKoma(source).changes)
      expect(applyChanges(formatted, formatKoma(formatted).changes)).toBe(formatted)
    }
    const next = directText('---\nlayout: cover\n---\n[title: A]\n+++\n---\nclass: big\n---\n')
    expect(next.findings.map((f) => f.code)).not.toContain('misplaced-settings')
  })
  it('LANG-003: diagnoses reserved delimiter text after a byte order mark', () => {
    for (const source of ['\ufeff+++ x\n\n[title: A]\n', '\ufeff=== x\ntitle: A\n===\n']) {
      expect(directText(source).findings.map((f) => f.code)).toContain('delimiter-text-reserved')
      expect(parseWithDiagnostics(source).diagnostics.map((f) => f.code)).toContain(
        'delimiter-text-reserved',
      )
    }
  })
  it.each([
    '[main:\n  unfinished',
    '```text\nunfinished',
    '$$\nunfinished',
    '::: \nbody { color: red }',
    '"""\nunfinished',
  ])('recovers at a column-zero page break after %s', (unfinished) => {
    const source = `${unfinished}\n+++\n[title: Next]\n`
    const read = directText(source)
    expect(pages(read.tree).some((p) => nodes(p).some((n) => text(n, 'role') === 'title'))).toBe(
      true,
    )
    expect(scanLines(source).lines.some((l) => l.kind === 'page')).toBe(true)
  })
})

describe('LANG-004: page notes and deck-only CSS', () => {
  it('preserves unknown note attributes and diagnoses them without audience text', () => {
    const source =
      '[title: Page]\n""" future="unchanged"\nFirst note.\n"""\n"""\nSecond note.\n"""\n'
    const read = directText(source)
    expect(read.findings.map((f) => f.code)).toContain('unknown-note-attribute')
    expect(parseWithDiagnostics(source).diagnostics.map((f) => f.code)).toContain(
      'unknown-note-attribute',
    )
    expect(
      nodes(required(pages(read.tree)[0])).filter((n) => text(n, 'role') === 'notes'),
    ).toHaveLength(2)
    expect(readThrough(source).pages).toHaveLength(1)
  })
  it('rejects page CSS while retaining document CSS', () => {
    const source =
      '===\ncss: |\n  page { color: red }\n===\n[title: First]\n+++\n:::\npage { color: blue }\n:::\n[title: Second]\n'
    const read = directText(source)
    expect(text(read.tree, 'css')).toContain('red')
    expect(pages(read.tree)).toHaveLength(2)
    expect(pages(read.tree).map((p) => text(p, 'css'))).toEqual([undefined, undefined])
    expect(read.findings.map((f) => f.code)).toContain('misplaced-scoped-block')
  })
})

describe('LANG-018 LANG-019: delimiter presentation and explicit formatting', () => {
  it('highlights page breaks separately and reserved suffixes as comments', () => {
    const source = '++++ future\n'
    expect(tokenize(source).map((t) => [source.slice(t.from, t.to), t.tag])).toEqual([
      ['++++', 'page-break'],
      [' future', 'comment'],
    ])
  })
  it('normalizes counts only on explicit formatting and preserves extra blank lines', () => {
    const source =
      '====\ntitle: Demo\n====\n\n\n----\nlayout: section\n----\n[title: First]\n++++\n[title: Next]\n'
    expect(scanLines(source).lines.some((l) => l.text === '++++')).toBe(true)
    const result = applyChanges(source, formatKoma(source).changes)
    expect(result).toBe(
      '===\ntitle: Demo\n===\n\n\n---\nlayout: section\n---\n\n[title: First]\n\n+++\n\n[title: Next]\n',
    )
    expect(applyChanges(result, formatKoma(result).changes)).toBe(result)
  })
})

function required<T>(value: T | undefined | null): T {
  if (value == null) throw Error('Missing fixture result')
  return value
}
