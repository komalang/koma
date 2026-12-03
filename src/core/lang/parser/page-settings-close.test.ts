import { describe, expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../format'
import { parseWithDiagnostics } from '../parser'
import { readWritten } from '../text'
import { scanLines } from './lines'

/**
 * LANG-020, LANG-021: in a page's settings a column-zero `---` always closes, even inside a
 * YAML value left open. The block is kept and not applied, its YAML is reported as `bad-yaml`
 * on the line that opens the value, and the page's content after the closer reads.
 */

const ENDINGS = { LF: '\n', CRLF: '\r\n', CR: '\r' } as const

/** Each case's settings lines, after `---`; the value opens on the first one. */
const OPEN = {
  'a Koma-like line that opens a flow sequence': ['[box:'],
  'a flow sequence value': ['class: [dark'],
  'a quoted value': ['class: "dark'],
  'a flow sequence line': ['[a, b'],
} as const

const page = (settings: readonly string[], eol: string) =>
  ['[title: A]', '', '+++', '', '---', ...settings, '---', '', '[title: B]', ''].join(eol)

describe.each(Object.entries(ENDINGS))('with %s line endings', (_name, eol) => {
  it.each(Object.entries(OPEN))('%s is closed by ---', (_kind, settings) => {
    const source = page(settings, eol)
    const read = readWritten(source)
    const codes = read.findings.map((finding) => finding.code)
    expect(codes).not.toContain('unclosed-settings')
    expect(codes).not.toContain('misplaced-settings')
    // Line 6 opens the value (lines 1-5 are the first page, the break and the opening ---).
    // A root-level flow value is also not a mapping, which is said on the same line.
    const said = read.findings.filter((f) => f.code === 'bad-yaml').map((f) => f.line)
    expect(said.length).toBeGreaterThan(0)
    expect(new Set(said)).toEqual(new Set([6]))
    const { diagnostics } = parseWithDiagnostics(source)
    const placed = diagnostics
      .filter((d) => d.code === 'bad-yaml')
      .map((d) => d.position.start.line)
    expect(placed.length).toBeGreaterThan(0)
    expect(new Set(placed)).toEqual(new Set([6]))

    // The block is kept as settings, closed at its own ---, and [title: B] is a koma.
    const kinds = scanLines(source).lines.map((line) => line.kind)
    expect(kinds[4]).toBe('front')
    expect(['setting', 'setting-other']).toContain(kinds[5])
    expect(kinds[6]).toBe('front')
    expect(kinds[8]).toBe('one')
    expect(kinds.filter((kind) => kind === 'one')).toHaveLength(2)

    // The formatter reads the same block: it does not hold back the page, and is stable.
    const formatted = formatKoma(source)
    const skipped = formatted.skipped.map((finding) => finding.code)
    expect(skipped).not.toContain('unclosed-settings')
    expect(skipped).not.toContain('misplaced-settings')
    const once = applyChanges(source, formatted.changes)
    expect(formatKoma(once).changes).toEqual([])
  })
})

describe('what does not change', () => {
  it('a value left open with no closing --- is held back to the next page', () => {
    const source = '[title: A]\n\n+++\n\n---\nclass: [dark\n\n+++\n\n[title: C]\n'
    const read = readWritten(source)
    expect(read.findings.map((finding) => finding.code)).toContain('unclosed-settings')
    expect(scanLines(source).lines.filter((line) => line.kind === 'one')).toHaveLength(2)
  })

  it('deck settings still read a --- line inside an open value as part of the block', () => {
    const source = '===\ntitle: [a,\n---\nb]\n===\n\n[title: A]\n'
    const kinds = scanLines(source).lines.map((line) => line.kind)
    // The --- line belongs to the deck's settings; the block closes at its ===.
    expect(kinds[2]).not.toBe('front')
    expect(kinds[4]).toBe('front')
    expect(kinds[6]).toBe('one')
    expect(readWritten(source).findings.map((f) => f.code)).not.toContain('unclosed-settings')
  })
})
