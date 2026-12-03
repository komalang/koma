import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { applyChanges, formatKoma } from './format'

it('tracked Koma examples, templates and fixtures are already formatted', () => {
  const files = execFileSync('git', ['ls-files', '-z', '--', '*.koma'], { encoding: 'utf8' })
    .split('\0')
    .filter(Boolean)
  expect(files.length).toBeGreaterThan(0)
  for (const file of files) {
    const source = readFileSync(file, 'utf8')
    expect(applyChanges(source, formatKoma(source).changes), file).toBe(source)
  }
})
