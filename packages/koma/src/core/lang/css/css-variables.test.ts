import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { applyChanges, formatKoma } from '../format'
import { readText } from '../text'
import { PUBLIC_VARIABLES } from './css-variables'

const SPEC = readFileSync(join(__dirname, '../../../../../../docs/spec/themes.md'), 'utf8')

it('THM-022: the public variables are the spec table’s, in one place', () => {
  const start = SPEC.indexOf('- **THM-022')
  const end = SPEC.indexOf('- **THM-002', start)
  const table = SPEC.slice(start, end)
    .split('\n')
    .filter((line) => /^\s*\| \x60--/.test(line))
    .map((line) => line.split('|')[1])
    .join('\n')
  const listed = [...table.matchAll(/`(--[a-z0-9-]+)`(?: to `(--[a-z0-9-]+)`)?/g)].flatMap(
    ([, first, last]) => {
      if (!last) return [first as string]
      // `--koma-chart-1` to `--koma-chart-6`
      const base = (first as string).replace(/\d+$/, '')
      const to = Number(last.replace(/^.*-/, ''))
      return Array.from({ length: to }, (_, i) => `${base}${i + 1}`)
    },
  )
  expect([...PUBLIC_VARIABLES].sort()).toEqual([...new Set(listed)].sort())
})

it('THM-022: former --slide-* variables are no longer flagged or rewritten', () => {
  const source =
    '===\ncss: |\n  page { --slide-primary: red; --slide-paragraph-gap: 0.5em; color: var(--slide-primary); }\n===\n\n+++\n\n[main: A]\n'
  expect(readText(source).findings).toEqual([])
  expect(applyChanges(source, formatKoma(source).changes)).toBe(source)
})
