import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../format'
import { parseKoma, parseWithDiagnostics } from '../parser'
import { scanLines } from '../parser/lines'
import { readText } from '../text'
import { ended, PIECES } from './line-endings.test-util'
import { lineFeeds, mostUsedEnding } from './line-feeds'

const deckText = fc.array(fc.constantFrom(...PIECES), { maxLength: 14 }).map((p) => p.join(''))
/** What the reader says, by line, whatever the length of the line breaks. */
const said = (text: string) =>
  readText(text).findings.map(({ code, level, line, detail }) => ({ code, level, line, detail }))
/** Offsets in the file, which a CR before each LF moves, and a line's text, which it ends. */
const ABSOLUTE = new Set(['from', 'to', 'bracket', 'close', 'text'])
/** Each line as classified, without what the length of the line breaks changes. */
const lineShape = (text: string) =>
  JSON.parse(
    JSON.stringify(scanLines(text).lines, (key, value) => (ABSOLUTE.has(key) ? undefined : value)),
  )

describe('LANG-003, KAST-001: a line ends at LF, CRLF or a lone CR', () => {
  it('reads a lone CR as a line end', () => {
    const lines = scanLines('[title: A]\r[box: x]\r').lines
    expect(lines.map((line) => [line.from, line.to, line.kind])).toEqual([
      [0, 10, 'one'],
      [11, 19, 'one'],
      [20, 20, 'text'],
    ])
    expect(lineShape('[title: A]\r[box: x]\r')).toEqual(lineShape('[title: A]\n[box: x]\n'))
    expect(readText('[title: A]\r[box: x]\r').tree).toEqual(readText('[title: A]\n[box: x]\n').tree)
  })

  it('a deck written with lone CRs reads exactly as with LF, at the same offsets', () => {
    fc.assert(
      fc.property(deckText, (lf) => {
        const cr = ended(lf, '\r')
        expect(lineFeeds(cr)).toBe(lf)
        expect(parseKoma(cr)).toEqual(parseKoma(lf))
        expect(parseWithDiagnostics(cr).diagnostics).toEqual(parseWithDiagnostics(lf).diagnostics)
        expect(readText(cr).findings).toEqual(readText(lf).findings)
        expect(scanLines(cr)).toEqual(scanLines(lf))
      }),
      { numRuns: 120 },
    )
  })

  it('a deck reads the same with LF, CRLF and CR: the same lines and findings', () => {
    fc.assert(
      fc.property(deckText, (lf) => {
        const [first, ...rest] = [lf, ended(lf, '\r\n'), ended(lf, '\r')].map((text) => ({
          lines: lineShape(text),
          said: said(text),
        }))
        for (const other of rest) expect(other).toEqual(first)
      }),
      { numRuns: 120 },
    )
  })

  it('FMT-001: formatting keeps a lone-CR file in CR, with the same changes as its LF reading', () => {
    fc.assert(
      fc.property(deckText, (lf) => {
        const cr = ended(lf, '\r')
        const fromLf = formatKoma(lf)
        const fromCr = formatKoma(cr)
        expect(
          fromCr.changes.map((c) => ({ ...c, insert: c.insert.replaceAll('\r', '\n') })),
        ).toEqual(fromLf.changes)
        const out = applyChanges(cr, fromCr.changes)
        expect(out).not.toContain('\n')
        expect(out).toBe(ended(applyChanges(lf, fromLf.changes), '\r'))
      }),
      { numRuns: 120 },
    )
  })

  it('names the ending most line breaks use, LF on a tie', () => {
    expect(mostUsedEnding('a\rb\rc\n')).toBe('\r')
    expect(mostUsedEnding('a\r\nb\rc\r\n')).toBe('\r\n')
    expect(mostUsedEnding('a\rb\n')).toBe('\n')
    expect(mostUsedEnding('one line')).toBe('\n')
  })
})
