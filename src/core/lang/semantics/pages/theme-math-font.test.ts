import { expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../../format'
import { readKomaTheme } from './koma-theme'

it.each(['fira', 'stix2', 'newcm'] as const)(
  'THM-001 RND-003: theme mathFont=%s is explicit and independent of body CSS',
  (font) => {
    const source = `\uFEFF===\r\ntitle: Fictional\r\nmathFont: ${font}\r\ncss: |\r\n  page { font-family: sans-serif; }\r\n===\r\n`
    const read = readKomaTheme(source)
    expect(read.mathFont).toBe(font)
    expect(read.problems).toEqual([])
    expect(read.css).toContain('sans-serif')
    const formatted = applyChanges(source, formatKoma(source).changes)
    expect(formatted).toContain(`mathFont: ${font}`)
    expect(formatKoma(formatted).changes).toEqual([])
    expect(readKomaTheme(formatted).mathFont).toBe(font)
  },
)
it.each(['https://example.test/font', 'unknown', '123', '{inline: fira, display: stix2}'])(
  'THM-001 RND-004: unsupported theme mathFont %s is diagnosed without changing its source',
  (font) => {
    const source = `===\nmathFont: ${font}\n===\n`
    const read = readKomaTheme(source)
    expect(read.mathFont).toBeUndefined()
    expect(read.problems.join(' ')).toContain('mathFont must be fira, stix2 or newcm')
    expect(source).toContain(font)
  },
)
