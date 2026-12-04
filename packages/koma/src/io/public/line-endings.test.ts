import { describe, expect, it } from 'vitest'
import { detectLineEnding, fromLF, isLineEnding, toLF } from './line-endings'

describe('line endings', () => {
  it('FMT-001: detects LF, CRLF, and the more common one when mixed', () => {
    expect(detectLineEnding('a\nb\n')).toBe('\n')
    expect(detectLineEnding('a\r\nb\r\n')).toBe('\r\n')
    expect(detectLineEnding('a\r\nb\r\nc\n')).toBe('\r\n')
    expect(detectLineEnding('a\r\nb\nc\n')).toBe('\n')
    expect(detectLineEnding('no line break')).toBe('\n')
  })

  it('FMT-001: edits in LF and saves with the line ending the file had', () => {
    const file = '# Title\r\n\r\nText\r\n'
    const ending = detectLineEnding(file)
    const edited = `${toLF(file)}More\n`
    expect(toLF(file)).toBe('# Title\n\nText\n')
    expect(fromLF(edited, ending)).toBe('# Title\r\n\r\nText\r\nMore\r\n')
    expect(fromLF('a\nb\n', '\n')).toBe('a\nb\n')
  })

  it('FMT-001: a CRLF file read and saved without edits comes back byte for byte', () => {
    const file = '---\r\ntitle: T\r\n---\r\n\r\n# A\r\n\r\n---\r\n\r\n$$\r\nx\r\n$$\r\n'
    expect(fromLF(toLF(file), detectLineEnding(file))).toBe(file)
  })

  it('FMT-001, LANG-003: a file ending its lines with a lone CR is edited in LF and saved in CR', () => {
    expect(detectLineEnding('a\rb\r')).toBe('\r')
    expect(detectLineEnding('a\rb\rc\n')).toBe('\r')
    expect(detectLineEnding('a\rb\nc\n')).toBe('\n')
    expect(detectLineEnding('a\r\nb\r\nc\r')).toBe('\r\n')
    const file = '===\rtheme: default\r===\r\r[title: A]\r\r+++\r\r[main:\r  - x\r]\r'
    expect(toLF(file)).toBe(file.replaceAll('\r', '\n'))
    expect(fromLF(toLF(file), detectLineEnding(file))).toBe(file)
    expect(fromLF(`${toLF(file)}More\n`, '\r')).toBe(`${file}More\r`)
  })

  it('FMT-001: a mixed file is saved with the ending most of its lines use', () => {
    expect(fromLF(toLF('a\rb\rc\n'), detectLineEnding('a\rb\rc\n'))).toBe('a\rb\rc\r')
    expect(fromLF(toLF('a\r\nb\rc\n'), detectLineEnding('a\r\nb\rc\n'))).toBe('a\nb\nc\n')
  })

  it('FMT-001: a stored format names only LF, CRLF or CR', () => {
    expect(['\n', '\r\n', '\r'].every(isLineEnding)).toBe(true)
    expect(['\n\r', '', undefined, 'cr'].some(isLineEnding)).toBe(false)
  })
})
