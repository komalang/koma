import { describe, expect, it } from 'vitest'
import { parseWithDiagnostics } from '../parser'
import { readWritten } from '../text'
import { parseYamlSettings } from './yaml-settings'

/**
 * LANG-021: a deck settings value that opens a flow collection or a quote and never closes it
 * is reported on the line where it opens, not where YAML notices it (the next line or the
 * block's end). Other YAML errors keep the line YAML gives. A page's settings are the same:
 * their `---` closes them even after an open value (LANG-020, page-settings-close.test.ts).
 */

const ENDINGS = { LF: '\n', CRLF: '\r\n', CR: '\r' } as const

const VALUES = {
  'a flow sequence': '[unclosed',
  'a flow map': '{a: 1',
  'a nested flow sequence': '[1, [2, 3]',
  'a double quote': '"open',
  'a single quote': "'open",
} as const

const lines = (written: string[], eol: string) => `${written.join(eol)}${eol}`

describe.each(Object.entries(ENDINGS))('with %s line endings', (_name, eol) => {
  it.each(Object.entries(VALUES))(
    '%s left open in the deck settings is said on its line',
    (_kind, value) => {
      // Line 3 opens it; YAML would see the problem on line 4 or at the closing ===.
      const source = lines(
        ['===', 'theme: default', `title: ${value}`, 'size: 16:9', '===', '', '[title: A]'],
        eol,
      )
      const read = readWritten(source)
      expect(read.findings.filter((f) => f.code === 'bad-yaml').map((f) => f.line)).toEqual([3])
      const { diagnostics } = parseWithDiagnostics(source)
      expect(
        diagnostics.filter((d) => d.code === 'bad-yaml').map((d) => d.position.start.line),
      ).toEqual([3])
    },
  )
})

describe('other YAML errors keep the position YAML gives', () => {
  it('a stray closing bracket is said where it stands', () => {
    const parsed = parseYamlSettings('a: [1, 2]]\nb: 3\n', 10)
    expect(parsed.problems[0]).toMatchObject({ line: 10, column: 10 })
  })

  it('a value closed on a later line is not an error', () => {
    expect(parseYamlSettings('a: [1,\n  2]\nb: 3\n').problems).toEqual([])
  })

  it('the column is the opening bracket’s', () => {
    const parsed = parseYamlSettings('theme: default\ntitle: [unclosed\nsize: 16:9\n', 1)
    expect(parsed.problems[0]).toMatchObject({ line: 2, column: 8 })
  })
})
