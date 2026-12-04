import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { capped } from './readers/common'
import { IMPORT_WARNINGS, importWarning, placeholders } from './warnings'

const KINDS = ['unsupported', 'linked-image', 'unreadable', 'metadata', 'layout']

/** The import layer's own source files, without its tests. */
function sources(dir = 'packages/koma/src/import'): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return sources(path)
    return /\.ts$/.test(entry.name) && !/\.test(-util)?\.ts$/.test(entry.name) ? [path] : []
  })
}

describe('IO-023: every import warning has a code', () => {
  it('IO-023: each code has a kind and an English summary whose values are words', () => {
    for (const [code, { kind, summary }] of Object.entries(IMPORT_WARNINGS)) {
      expect(code).toMatch(/^[a-z][a-z\d]*(?:-[a-z\d]+)*$/)
      expect(KINDS).toContain(kind)
      expect(summary.trim()).not.toBe('')
      // A summary's only braces are its values, so the type of its values and its wording agree.
      expect(summary.replace(/\{\w+\}/g, '')).not.toMatch(/[{}]/)
    }
  })

  it('IO-023: a warning carries its code and values, and its summary is the English filled in', () => {
    expect(importWarning('animations', 2)).toEqual({
      kind: 'unsupported',
      code: 'animations',
      page: 2,
      summary: 'Animations are left out',
    })
    expect(importWarning('tex-command', { command: 'fictional' })).toEqual({
      kind: 'unsupported',
      code: 'tex-command',
      params: { command: 'fictional' },
      summary: 'The command \\fictional is not carried',
    })
    expect(importWarning('layout-tangled-areas', { count: 3 }, 4)).toMatchObject({
      kind: 'layout',
      page: 4,
      summary:
        "The page's layout is not clear (3 body areas that overlap or do not stand in columns); its content stays in the page's flow",
    })
    expect(placeholders('The page proportions {width}:{height} are not a size')).toEqual([
      'width',
      'height',
    ])
    const many = Array.from({ length: 501 }, (_, page) => importWarning('animations', page + 1))
    expect(capped(many).at(-1)).toEqual({
      kind: 'unsupported',
      code: 'more-warnings',
      params: { count: 1 },
      summary: '1 more warning(s)',
    })
  })

  it('IO-023: the import layer gives no warning outside the table', () => {
    const handMade = sources()
      .filter((path) => !/\/(?:ir|warnings)\.ts$/.test(path))
      .filter((path) => /\bsummary\s*:/.test(readFileSync(path, 'utf8')))
    expect(handMade).toEqual([])
  })
})
