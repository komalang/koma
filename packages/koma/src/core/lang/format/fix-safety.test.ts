import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { FindingCode } from '../core'
import { readText } from '../text'
import { FIX_SAFETY, fixIsSafe } from './fix-safety'

const ROOT = join(__dirname, '../../../../../..')

/** One small deck for each code whose findings carry a fix. */
const SAMPLES: Record<keyof typeof FIX_SAFETY, string> = {
  'line-no-height': '+++\n\n[line x1=0 y1=0 x2=100px y2=0 h=40px:]\n',
  'label-at-unused': '+++\n\n[line x1=0 y1=0 x2=100px y2=0 label-at=25%:]\n',
  'deep-heading': '+++\n\n[main:\n  ## 見出し\n]\n',
  'missing-colon': '+++\n\n[title Why]\n',
  'joined-tag': '+++\n\n[box#a.card: A]\n',
  'figure-caption-split': '+++\n\n[figure:\n  A\n  [image src="plot.svg":]\n  B\n]\n',
  'root-outside-math': '+++\n\n[main:\n  √2 is not a fraction.\n]\n',
  'dashes-not-rule': '+++\n\n[main:\n  A\n  ---\n  B\n]\n',
  'tab-indent': '+++\n\n[main:\n\t[box: A]\n]\n',
  'notes-time': '+++\n\n[main: A]\n"""\n0:59 + 0:04 = 1:03\n"""\n',
  'presentation-attribute': '+++\n\n[box color=red: A]\n',
  'empty-definition': '+++\n\nTerm\n:\n',
  'invalid-unquoted-scalar': '+++\n\n[box data-source=fig.3: A]\n',
  'image-body': '+++\n\n[image src="plot.svg": A plot]\n',
  'radius-on-ellipse': '+++\n\n[shape type=ellipse radius=8px x=0 y=0 w=100px h=100px: A]\n',
  'shape-border-radius':
    '+++\n\n[shape type=rect x=0 y=0 w=100px h=60px style="border-radius: 8px": A]\n',
}

/** The files under `dir` whose names match, apart from installed and built folders. */
function filesUnder(dir: string, match: RegExp): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name.startsWith('.') || /^(node_modules|dist.*|test-results)$/.test(entry.name))
      return []
    const path = join(dir, entry.name)
    return entry.isDirectory() ? filesUnder(path, match) : match.test(entry.name) ? [path] : []
  })
}

/**
 * The codes of the findings the language core writes with a `fix`: each `code: '…'` whose
 * literal, up to the next code, sets `fix`.
 */
function codesWrittenWithFix(): string[] {
  const codes = new Set<string>()
  for (const file of filesUnder(
    join(ROOT, 'packages/koma/src/core/lang'),
    /(?<!\.test(-util)?)\.ts$/,
  )) {
    const text = readFileSync(file, 'utf8')
    const at = [...text.matchAll(/\bcode: '([a-z-]+)'/g)]
    at.forEach((match, i) => {
      const window = text.slice(match.index, at[i + 1]?.index ?? text.length)
      if (/\bfix\s*:|\{\s*fix\s*\}/.test(window) && match[1]) codes.add(match[1])
    })
  }
  return [...codes].sort()
}

describe('CLI-010: each fix is safe or unsafe, and koma check --write makes only the safe ones', () => {
  it('lists every code the language core writes with a fix, and no other', () => {
    expect(Object.keys(FIX_SAFETY).sort()).toEqual(codesWrittenWithFix())
  })

  it('reaches each listed code with its fix', () => {
    for (const [code, source] of Object.entries(SAMPLES)) {
      const findings = readText(source).findings.filter((f) => f.code === code)
      expect(
        findings.some((f) => f.fix),
        code,
      ).toBe(true)
    }
  })

  it('lists the code of every fix in the repository’s decks, test fixtures and samples', () => {
    const decks = filesUnder(ROOT, /\.koma$/).map((path) => ({
      name: relative(ROOT, path),
      text: readFileSync(path, 'utf8'),
    }))
    expect(decks.length).toBeGreaterThan(50)
    const unlisted = [
      ...decks,
      ...Object.entries(SAMPLES).map(([name, text]) => ({ name, text })),
    ].flatMap(({ name, text }) =>
      readText(text)
        .findings.filter((f) => f.fix && !(f.code in FIX_SAFETY))
        .map((f) => `${name}: ${f.code}`),
    )
    expect(unlisted).toEqual([])
  })

  it('LANG-011: ## is not made # by a safe fix, as h4 becomes h3; a line’s idle h is', () => {
    expect(fixIsSafe('deep-heading')).toBe(false)
    expect(fixIsSafe('line-no-height')).toBe(true)
    // A code that is not listed is never taken as safe.
    expect(fixIsSafe('not-a-code' as FindingCode)).toBe(false)
  })
})
