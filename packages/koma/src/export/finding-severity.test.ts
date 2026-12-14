/**
 * A finding's level follows from what happens to what it is about: an error when export is
 * refused or written content does not reach the output, a warning when the output is made but
 * may differ from what was meant, a note when it only informs (the diagnostic list in
 * language-semantics.md). Each case is checked against what the deck and its export do.
 */
import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { FINDING_CODES, type FindingCode, UNRESOLVED } from '../core/lang/core'
import { formatKoma } from '../core/lang/format'
import { parseWithDiagnostics } from '../core/lang/parser'
import { readText } from '../core/lang/text'
import { buildDeck } from '../core/model/deck'
import { loadCharts } from '../render/chart/chart'
import { renderSlide } from '../render/slide'
import { exportProblems } from './validation'

// Charts are drawn once their drawing is loaded, as a deck with one loads it first.
beforeAll(() => loadCharts())

type Outcome = 'refused' | 'dropped' | 'output' | 'informs'
const LEVEL = { refused: 'error', dropped: 'error', output: 'warning', informs: 'note' } as const

/** A source that gives the finding, and words written in it that the output should carry. */
type Case = {
  source: string
  written: string
  outcome: Outcome
  themeDocument?: boolean
  /** The deck's CSS files as its folder has them, when it reads files. */
  cssFiles?: ReadonlyMap<string, string>
}

const THEME =
  '===\ntags: {lab-theorem: {extends: box}}\n===\n+++\n---\nlayout: pair\nslots: {left: {x: 0%, y: 0%, w: 50%, h: 50%}}\n---\n[lab-theorem slot=left x=0% y=0% w=50% h=50%: Example]\n'

const CASES: Partial<Record<FindingCode, Case>> = {
  'missing-colon': { source: '[title Koma Marker]\n', written: 'Marker', outcome: 'dropped' },
  'joined-tag': {
    source: '[box#a.card:\n  Marker\n  [box: Inner]\n]\n',
    written: 'Marker',
    outcome: 'dropped',
  },
  'bare-word': { source: '[box foo: Marker]\n', written: 'Marker', outcome: 'output' },
  'group-attribute': {
    source: '[group x=10%:\n  [box x=1% y=1%: Marker]\n]\n',
    written: 'Marker',
    outcome: 'output',
  },
  'empty-group': {
    source: '[group:]\n[box x=1% y=1%: Marker]\n',
    written: 'Marker',
    outcome: 'output',
  },
  'reserved-setting': {
    source: '===\nkoma: 1\n===\n[box: Marker]\n',
    written: 'Marker',
    outcome: 'output',
  },
  'unsupported-declaration': {
    source: '::: thing\nMarker\n:::\n[box: Other]\n',
    written: 'Marker',
    outcome: 'dropped',
  },
  'citation-unsupported': {
    source: '[box: Marker [@key]]\n',
    written: '[@key]',
    outcome: 'output',
  },
  'empty-span': {
    source: '[box: Marker [ ]{.blank}]\n',
    written: '[ ]{.blank}',
    outcome: 'output',
  },
  // A heading with two marks is still a heading, drawn like one with `#`.
  'deep-heading': { source: '[box:\n  ## Marker\n]\n', written: 'Marker', outcome: 'informs' },
  'type-not-set': {
    source: '===\nsize: A4\n===\n\n# Marker\n',
    written: 'Marker',
    outcome: 'informs',
  },
  'type-unused-feature': {
    source: '===\ntype: article\n===\n\n[box step=1: Marker]\n',
    written: 'Marker',
    outcome: 'informs',
  },
  'empty-definition': {
    source: '[box:\n:\n]',
    written: ':</',
    outcome: 'output',
  },
  'unknown-class': {
    source: '[box: [Marker]{.nowhere}]\n',
    written: 'Marker',
    outcome: 'output',
  },
  'delimiter-text-reserved': {
    source: '+++ x\n\n[box: Marker]\n',
    written: 'Marker',
    outcome: 'output',
  },
  'unclosed-settings': {
    source: '---\nlayout: content\n[box: Marker]\n',
    written: 'Marker',
    outcome: 'refused',
  },
  'bad-yaml': {
    source: '===\ntitle: [a\n===\n[box: Marker]\n',
    written: 'Marker',
    outcome: 'refused',
  },
  'duplicate-setting': {
    source: '===\ntitle: a\ntitle: b\n===\n[box: Marker]\n',
    written: 'Marker',
    outcome: 'refused',
  },
  'unknown-setting': {
    source: '===\nfoo: a\n===\n[box: Marker]\n',
    written: 'Marker',
    outcome: 'output',
  },
  'setting-out-of-scope': {
    source: '[box: A]\n\n+++\n\n---\nsize: 4:3\n---\n[box: Marker]\n',
    written: 'Marker',
    outcome: 'output',
  },
  'setting-not-applied': {
    source: '===\nlogo-alt: x\n===\n[box: Marker]\n',
    written: 'Marker',
    outcome: 'output',
  },
  // The `---` line after content is not drawn; what follows it is.
  'misplaced-settings': { source: '[box: A]\n---\nMarker\n', written: '---', outcome: 'dropped' },
  'dashes-not-rule': {
    source: '[box:\n  A\n  ---\n  Marker\n]\n',
    written: '---',
    outcome: 'output',
  },
  // A look written as an attribute has no effect; what the element holds is drawn.
  'presentation-attribute': {
    source: '[box gap=24px: Marker]\n',
    written: 'Marker',
    outcome: 'output',
  },
  'invalid-unquoted-scalar': {
    source: '[box data-x=a.b: Marker]\n',
    written: 'Marker',
    outcome: 'output',
  },
  'radius-on-ellipse': {
    source: '[shape type=ellipse radius=8px x=1% y=1% w=200px h=200px: Marker]\n',
    written: 'Marker',
    outcome: 'output',
  },
  'shape-border-radius': {
    source: '[shape x=1% y=1% w=300px h=200px style="border-radius: 8px": Marker]\n',
    written: 'Marker',
    outcome: 'output',
  },
  'unknown-attribute': { source: '[box foo=1: Marker]\n', written: 'Marker', outcome: 'output' },
  'part-selector-unmatched': {
    source: '===\ncss: |\n  ul { color: red; }\n===\n\n[box: Marker]\n',
    written: 'Marker',
    outcome: 'output',
  },
  // A grid on `page` is left out; the page draws with its body's grid (THM-023).
  'legacy-page-grid': {
    source:
      '===\ncss: |\n  page { display: grid; grid-template-rows: 1fr; }\n===\n\n[box: Marker]\n',
    written: 'Marker',
    outcome: 'output',
  },
  // An image's text is kept and not drawn (LANG-034).
  'image-body': {
    source: '[title: Kept]\n[image src="plot.svg": Marker]\n',
    written: 'Marker',
    outcome: 'dropped',
  },
  'figure-attribute-ignored': {
    source: '[figure:\n  [image #pic src="plot.svg":]\n  Marker\n]\n',
    written: 'Marker',
    outcome: 'output',
  },
  // A cell that is not a number is a missing point; the rest is drawn (CHT-002).
  'chart-not-number': {
    source: '[chart type=bar:\n  k,v\n  Marker,1\n  b,12%\n]\n',
    written: 'Marker',
    outcome: 'output',
  },
  // Data written two ways draws the chart's frame alone, its titles with it (CHT-002).
  'chart-data-conflict': {
    source: '[chart f="x" x-title="Marker":\n  k,v\n  a,1\n]\n',
    written: 'Marker',
    outcome: 'output',
  },
  'chart-no-data': {
    source: '[chart x-title="Marker":]\n',
    written: 'Marker',
    outcome: 'output',
  },
  'figure-child-unsupported': {
    source: '[figure:\n  [image src="plot.svg":]\n  [box: Marker]\n  Caption\n]\n',
    written: 'Marker',
    outcome: 'dropped',
  },
  'figure-caption-split': {
    source: '[figure:\n  Marker\n  [image src="plot.svg":]\n  After\n]\n',
    written: 'Marker',
    outcome: 'dropped',
  },
  'line-label-content': {
    source: '[line x1=0 y1=0 x2=100px y2=0:\n  Label\n  - Marker\n]\n',
    written: 'Label',
    outcome: 'output',
  },
  'label-at-unused': {
    source: '[title: Fixture marker]\n[line x1=0 y1=0 x2=100px y2=0 label-at=25%:]\n',
    written: 'Fixture marker',
    outcome: 'informs',
  },
  'line-no-height': {
    source: '[title: Fixture marker]\n[line x1=0 y1=0 x2=100px y2=0 h=40px:]\n',
    written: 'Fixture marker',
    outcome: 'output',
  },
  // A missing target suppresses the line and leaves the rest of the page visible.
  'unknown-target': {
    source:
      '[title: Fixture marker]\n[box #a x=0 y=0 w=100px h=50px: A]\n[line from=#a to=#gone:]\n',
    written: 'Fixture marker',
    outcome: 'output',
  },
  'line-end-overridden': {
    source:
      '[title: Fixture marker]\n[box #a x=0 y=0 w=100px h=50px: A]\n[line from=#a x1=0 y1=0 x2=300px y2=0:]\n',
    written: 'Fixture marker',
    outcome: 'output',
  },
  'line-points-overridden': {
    source: '[title: Fixture marker]\n[line points="0,0 100,50 200,0" x1=0 y1=0 route=elbow:]\n',
    written: 'Fixture marker',
    outcome: 'output',
  },
  'misplaced-scoped-block': { source: ':::\nMarker\n:::\n', written: 'Marker', outcome: 'refused' },
  'css-file-unavailable': {
    source: '===\ncss: a.css\n===\n[box: Marker]\n',
    written: 'Marker',
    outcome: 'refused',
    cssFiles: new Map(),
  },
  'unclosed-notes': { source: '[box: A]\n"""\nMarker\n', written: 'A', outcome: 'refused' },
  'unknown-note-attribute': {
    source: '[box: A]\n""" x\nMarker\n"""\n',
    written: 'A',
    outcome: 'output',
  },
  // A memo is never output (LANG-048): one left open is refused, as unclosed notes are.
  'unclosed-memo': { source: '[box: A]\n::: x=1%\nMarker\n', written: 'A', outcome: 'refused' },
  'unknown-memo-attribute': {
    source: '[box: A]\n::: x=1% tone=blue\nMarker\n:::\n',
    written: 'A',
    outcome: 'output',
  },
  // A time sum in the notes is only offered a move into duration: (LANG-029).
  'notes-time': {
    source: '[box: Marker]\n"""\n1:03\n"""\n',
    written: 'Marker',
    outcome: 'informs',
  },
  'flow-over-slots': {
    source: '---\nlayout: content\n---\n[main: B]\n[box: Marker]\n',
    written: 'Marker',
    outcome: 'output',
  },
  'unclosed-element': { source: '[box:\nMarker\n', written: 'Marker', outcome: 'dropped' },
  'stray-close-line': { source: '[box: A]\n]\nMarker\n', written: 'Marker', outcome: 'informs' },
  'name-without-colon': { source: '[title]\n', written: '[title]', outcome: 'informs' },
  'tab-indent': { source: '[col:\n\t[box: Marker]\n]\n', written: 'Marker', outcome: 'output' },
  'root-outside-math': { source: '[box: √2 Marker]\n', written: 'Marker', outcome: 'output' },
  'unclosed-fence': { source: '```\nMarker\n', written: 'Marker', outcome: 'output' },
  'duplicate-slot': {
    source: '---\nlayout: content\n---\n[title: A]\n[title: Marker]\n',
    written: 'Marker',
    outcome: 'output',
  },
  'slot-not-in-layout': {
    source: '---\nlayout: cover\n---\n[main: Marker]\n',
    written: 'Marker',
    outcome: 'output',
  },
  'unknown-layout': {
    source: '---\nlayout: nosuch\n---\n[box: Marker]\n',
    written: 'Marker',
    outcome: 'output',
  },
  'complex-title-content': {
    source: '[title:\n- Marker\n- B\n]\n',
    written: 'Marker',
    outcome: 'output',
  },
  'duplicate-attribute': {
    source: '[box x=5% x=6%: Marker]\n',
    written: 'Marker',
    outcome: 'output',
  },
  'missing-unit': { source: '[box x=5: Marker]\n', written: 'Marker', outcome: 'output' },
  'bad-unit': { source: '[box x=5em: Marker]\n', written: 'Marker', outcome: 'output' },
  'bad-value': { source: '[box step=x: Marker]\n', written: 'Marker', outcome: 'output' },
  // A text marker is drawn as 💡; what the callout holds is drawn.
  'text-marker': {
    source: '[callout marker=Note: Marker]\n',
    written: 'Marker',
    outcome: 'output',
  },
  'zero-size': { source: '[box w=0: Marker]\n', written: 'Marker', outcome: 'output' },
  'bad-size': {
    source: '===\nsize: banana\n===\n[box: Marker]\n',
    written: 'Marker',
    outcome: 'output',
  },
  // Drawn only as a stand-in while edited; export refuses it.
  'bad-weight': {
    source: '[row:\n[col weight=-1: Marker]\n[col: B]\n]\n',
    written: 'Marker',
    outcome: 'refused',
  },
  'split-unresolved': {
    source: '[box:\n[row:\n[col: Marker]\n[col: B]\n]\n]\n',
    written: 'Marker',
    outcome: 'refused',
  },
  'step-effect-unused': {
    source: '[box step-effect=fade x=5%: Marker]\n',
    written: 'Marker',
    outcome: 'informs',
  },
  'unsupported-rotation': {
    source: '[box x=10% rotate=30:\n  [box rotate=20: Marker]\n]\n',
    written: 'Marker',
    outcome: 'output',
  },
  'missing-logo-alt': {
    source: '===\nlogo: a.png\n===\n[title: Marker]\n',
    written: 'Marker',
    outcome: 'output',
  },
  'duplicate-footnote': {
    source: '[box: A[^a] B[^a]]\n[^a]: First\n[^a]: Marker\n',
    written: 'Marker',
    outcome: 'output',
  },
  'theme-slot-no-geometry': {
    source: `${THEME}[title: Marker]\n`,
    written: 'Marker',
    outcome: 'output',
    themeDocument: true,
  },
}

/** Codes no deck text gives here, with why, and the level each has. */
const ELSEWHERE: Partial<
  Record<FindingCode, { level: 'error' | 'warning' | 'note'; why: string }>
> = {
  'role-contrast': { level: 'note', why: 'the role and body colours are measured in Chromium' },
  'font-unavailable': { level: 'warning', why: 'said while drawing: another face is used' },
  'animation-static': { level: 'warning', why: 'said by static export: the frames are drawn' },
  'step-css-motion-not-exported': {
    level: 'note',
    why: 'said after CSS is computed on a rendered stepped element',
  },
  'csv-uneven': { level: 'warning', why: 'said when a table file is read: blanks fill it' },
  'custom-layout-unresolved': {
    level: 'warning',
    why: 'needs a theme layout; the existing flow is kept',
  },
  'theme-slot-duplicate': { level: 'warning', why: 'theme document: the first sample is used' },
  'theme-layouts-unused': { level: 'note', why: 'said by koma lint of a theme folder: not read' },
  'bad-setting-line': {
    level: 'warning',
    why: 'a settings line YAML does not read; YAML says bad-yaml first',
  },
  // LANG-006: its content is drawn as a plain box, yet a name nothing defines stays an error.
  'unknown-tag': { level: 'error', why: 'drawn as a plain box; the unknown name is an error' },
  'root-not-container': { level: 'error', why: 'core tree shape check, not from source' },
  'not-a-page': { level: 'warning', why: 'core tree shape check, not from source' },
  'duplicate-id': { level: 'warning', why: 'core tree shape check, not from source' },
  'unknown-head': { level: 'warning', why: 'core tree shape check, not from source' },
  'misplaced-child': { level: 'warning', why: 'core tree shape check, not from source' },
  'mixed-free-box': { level: 'warning', why: 'core tree shape check, not from source' },
}

describe('diagnostic levels follow what happens to the text', () => {
  it('every code is either checked here or said elsewhere', () => {
    const listed = [...Object.keys(CASES), ...Object.keys(ELSEWHERE)].sort()
    expect(listed).toEqual([...FINDING_CODES].sort())
  })

  for (const [code, c] of Object.entries(CASES) as [FindingCode, Case][]) {
    it(`${code}: ${c.outcome} → ${LEVEL[c.outcome]}`, () => {
      const deck = buildDeck(c.source, undefined, {
        ...(c.themeDocument ? { themeDocument: true } : {}),
        ...(c.cssFiles ? { cssFiles: c.cssFiles } : {}),
      })
      const finding = deck.findings.find((f) => f.code === code)
      expect(finding, deck.findings.map((f) => f.code).join(' ')).toBeDefined()
      const html = deck.slides
        .map((slide) => renderSlide(slide, { base: 'https://example.com/deck.koma' }))
        .join('')
      const refused = exportProblems(deck).length > 0 || UNRESOLVED.has(code)
      const outcome: Outcome = refused
        ? 'refused'
        : !html.includes(c.written)
          ? 'dropped'
          : c.outcome === 'informs'
            ? 'informs'
            : 'output'
      expect(outcome).toBe(c.outcome)
      expect(finding?.level).toBe(LEVEL[c.outcome])
      // The linter, the Koma AST and the formatter say it at the same level.
      for (const f of readText(c.source).findings.filter((f) => f.code === code))
        expect(f.level).toBe(LEVEL[c.outcome])
      for (const d of parseWithDiagnostics(c.source).diagnostics.filter((d) => d.code === code))
        expect(d.level).toBe(LEVEL[c.outcome])
      for (const f of formatKoma(c.source).skipped.filter((f) => f.code === code))
        expect(f.level).toBe(LEVEL[c.outcome])
    })
  }
})

/** The diagnostic list in language-semantics.md: each code with its level and whether it exports. */
function specList() {
  const md = readFileSync(
    new URL('../../../../docs/spec/language-semantics.md', import.meta.url),
    'utf8',
  )
  const start = md.indexOf('## Diagnostics')
  const next = md.indexOf('\n## ', start + 1)
  const section = md.slice(start, next < 0 ? undefined : next)
  const WORD = { Error: 'error', Warning: 'warning', Note: 'note' } as const
  const rows = new Map<string, { level: string; exports: boolean }>()
  for (const line of section.split('\n').filter((l) => l.startsWith('| `'))) {
    const [, codes = '', level = '', exports = ''] = line.split('|').map((cell) => cell.trim())
    const base = WORD[level.match(/^(Error|Warning|Note)/)?.[1] as keyof typeof WORD]
    // A grouped row names its exceptions, such as Warning (`root-not-container` is Error).
    const except = new Map(
      [...level.matchAll(/`([a-z-]+)` is (Error|Warning|Note)/g)].map((m) => [
        m[1],
        WORD[m[2] as keyof typeof WORD],
      ]),
    )
    for (const [, code] of codes.matchAll(/`([a-z-]+)`/g))
      rows.set(code as string, {
        level: except.get(code as string) ?? base,
        exports: exports === '✓',
      })
  }
  return rows
}

describe('the diagnostic list in language-semantics.md is what the code does', () => {
  const rows = specList()
  const levelOf = (code: FindingCode) =>
    CASES[code] ? LEVEL[(CASES[code] as Case).outcome] : ELSEWHERE[code]?.level

  it('lists exactly the codes the code gives', () => {
    expect([...rows.keys()].sort()).toEqual([...FINDING_CODES].sort())
  })

  for (const code of FINDING_CODES)
    it(`${code}: the list gives its level and whether it exports`, () => {
      expect(rows.get(code)?.level).toBe(levelOf(code))
      const refused = UNRESOLVED.has(code) || CASES[code]?.outcome === 'refused'
      expect(rows.get(code)?.exports).toBe(!refused)
    })
})
