import { describe, expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../format'
import { readText } from '../text'
import { scanLines } from './lines'

const tidy = (source: string) => applyChanges(source, formatKoma(source).changes)
const kinds = (source: string) => scanLines(source).lines.map((line) => line.kind)
const codes = (source: string) => readText(source).findings.map((f) => f.code)

describe('LANG-003: // is ordinary text and ; is the comment mark', () => {
  it('LANG-003: treats // lines at root, in elements and in notes as text with no finding', () => {
    const source = '// drawn\n[box:\n  // also drawn\n]\n"""\nSaid\n// note text\n"""\n'
    expect(codes(source)).toEqual([])
    expect(kinds('[title: A]\n// drawn\n; hidden')).toEqual(['one', 'text', 'comment'])
  })
})

describe('LANG-019: tidying writes a comment as ; comment', () => {
  it('LANG-019: adds the one space after ; at the root and in elements, and nothing else', () => {
    const written = ';a\n;\n;  wide\n; done\n[box:\n;b\n  ;c\n  ;\n    ;d\n]\n'
    expect(tidy(written)).toBe('; a\n;\n;  wide\n; done\n[box:\n  ; b\n  ; c\n  ;\n    ;d\n]\n')
    expect(tidy(tidy(written))).toBe(tidy(written))
  })

  it('LANG-019: keeps CRLF and a BOM, and a read without tidying keeps ;x as written', () => {
    const written = '\ufeff;a\r\n+++\r\n\r\n[box:\r\n  ;b\r\n]\r\n'
    expect(tidy(written)).toBe('\ufeff; a\r\n\r\n+++\r\n\r\n[box:\r\n  ; b\r\n]\r\n')
    expect(readText(written).findings).toEqual([])
  })

  it('LANG-019: a run of ; is the author’s own, and tidying leaves it', () => {
    expect(tidy(';;; Section\n;;x\n')).toBe(';;; Section\n;;x\n')
  })
})
