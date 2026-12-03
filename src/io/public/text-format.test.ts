import { describe, expect, it } from 'vitest'
import { readText, writeText } from './text-format'

describe('readText and writeText', () => {
  it('FMT-001: keeps a UTF-8 BOM out of the text and puts it back on save', () => {
    const { text, format } = readText('﻿# Title\n')
    expect(text).toBe('# Title\n')
    expect(format.bom).toBe(true)
    expect(writeText(`${text}More\n`, format)).toBe('﻿# Title\nMore\n')
  })

  it('FMT-001: adds no BOM to a file that had none', () => {
    const { text, format } = readText('# Title\n')
    expect(format.bom).toBe(false)
    expect(writeText(text, format)).toBe('# Title\n')
  })

  it('FMT-001: a BOM and CRLF line endings both come back byte for byte', () => {
    const file = '﻿# A\r\n\r\n---\r\n\r\n# B\r\n'
    const { text, format } = readText(file)
    expect(text).toBe('# A\n\n---\n\n# B\n')
    expect(writeText(text, format)).toBe(file)
  })
})

it('FMT-014: a file read and written back unchanged is the same bytes', () => {
  for (const raw of ['[title: A]\n', '﻿[title: A]\r\n+++\r\n[main: B]\r\n', '[title: A]']) {
    const read = readText(raw)
    expect(writeText(read.text, read.format)).toBe(raw)
  }
})
