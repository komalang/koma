// @vitest-environment jsdom

import { readFileSync } from 'node:fs'
import { createComponent, render } from 'solid-js/web'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildDeck } from '../core/model/deck'
import type { PdfLayout } from '../core/model/resources/pdf-layout'
import { PrintDeck } from './PrintDeck'
import type { ExportStep } from './progress'

// Fictional pages: a tide talk with builds. Page 1 has none; page 2 two box steps; page 3 three
// listed items one at a time; page 4 a code block with three emphasis steps.
const SOURCE = `===
paginate: true
===
[title: Tides]
[main: Plain page]

+++

[title: Two builds]
[box #always x=5% y=20% w=40%: Always there]
[box #first x=5% y=40% w=40% step=1: First build]
[box #second x=5% y=60% w=40% step=2: Second build]

+++

[title: Items]
[main step-items=all:
  - High water at dawn
  - Low water at noon
  - High water at dusk
]

+++

[title: Code]
\`\`\`ts {1|2|3}
const dawn = 1
const noon = 2
const dusk = 3
\`\`\`
`
const SKIPPED = `${SOURCE}
+++
---
skip: true
---

[title: Backup]
[box #backup x=5% y=40% w=40% step=1: Backup build]
`

const deck = buildDeck(SOURCE)
const printCss = readFileSync('packages/koma/src/export/print.css', 'utf8')

beforeEach(() => {
  vi.stubGlobal('print', () => {})
  if (!HTMLElement.prototype.getAnimations)
    Object.defineProperty(HTMLElement.prototype, 'getAnimations', {
      configurable: true,
      value: () => [],
    })
  if (!('fonts' in document))
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { ready: Promise.resolve() },
    })
})

let stop = () => {}
afterEach(() => {
  stop()
  stop = () => {}
  vi.unstubAllGlobals()
  document.body.replaceChildren()
})

/** The print deck drawn without a listener, all at once, as the PDF prints it. */
function printDeck(
  options: { includeSteps?: boolean; layout?: PdfLayout; source?: string } = {},
  progress?: (step: ExportStep) => void,
) {
  stop()
  document.body.replaceChildren()
  const root = document.createElement('div')
  document.body.append(root)
  stop = render(
    () =>
      createComponent(PrintDeck, {
        deck: options.source ? buildDeck(options.source) : deck,
        layout: options.layout,
        includeSteps: options.includeSteps,
        progress,
        onDone: () => {},
        onError: (error) => {
          throw error
        },
      }),
    root,
  )
  return [...document.querySelectorAll<HTMLElement>('.print-deck .slide')]
}

const hidden = (slide: Element | undefined, id: string) =>
  slide?.querySelector(`#${id}`)?.classList.contains('step-hidden')
const hiddenItems = (slide: Element | undefined) =>
  [...(slide?.querySelectorAll('li') ?? [])].map((item) => item.classList.contains('step-hidden'))
const focused = (slide: Element | undefined) =>
  [...(slide?.querySelectorAll('.line[data-line]') ?? [])].flatMap((line) =>
    line.classList.contains('line-focus') ? [Number((line as HTMLElement).dataset.line)] : [],
  )
const pageNumber = (slide: Element | undefined) =>
  slide?.querySelector('.page-counter [data-value="page"]')?.textContent

describe('EXP-001: a PDF page per build stage', () => {
  it('prints each slide once with every build shown when the option is off, as before', () => {
    const slides = printDeck()
    expect(slides).toHaveLength(4)
    expect(document.querySelectorAll('.print-deck .step-hidden')).toHaveLength(0)
  })

  it('prints N + 1 stages for N builds and one page for a slide without builds', () => {
    const slides = printDeck({ includeSteps: true })
    // 1 + (2 + 1) + (3 + 1) + (2 + 1): the code block's three emphases are two builds.
    expect(slides).toHaveLength(11)
    expect(
      slides.map((slide) => slide.querySelector('[data-tag="title"], h1, h2')?.textContent),
    ).toEqual([
      'Tides',
      ...Array(3).fill('Two builds'),
      ...Array(4).fill('Items'),
      ...Array(3).fill('Code'),
    ])
    expect(slides[0]?.querySelectorAll('.step-hidden')).toHaveLength(0)
  })

  it('shows the unstepped boxes and the steps reached at each stage, hiding the later ones in place', () => {
    const [, zero, one, two] = printDeck({ includeSteps: true })
    expect([hidden(zero, 'always'), hidden(zero, 'first'), hidden(zero, 'second')]).toEqual([
      false,
      true,
      true,
    ])
    expect([hidden(one, 'always'), hidden(one, 'first'), hidden(one, 'second')]).toEqual([
      false,
      false,
      true,
    ])
    expect([hidden(two, 'always'), hidden(two, 'first'), hidden(two, 'second')]).toEqual([
      false,
      false,
      false,
    ])
    // The same box keeps its place: only its class changes, never its geometry.
    const style = (slide: Element | undefined) =>
      slide?.querySelector('#second')?.getAttribute('style')
    expect(style(zero)).toBe(style(two))
  })

  it('reveals step-items one item per stage', () => {
    const items = printDeck({ includeSteps: true }).slice(4, 8)
    expect(items.map(hiddenItems)).toEqual([
      [true, true, true],
      [false, true, true],
      [false, false, true],
      [false, false, false],
    ])
  })

  it('moves a stepped code block’s emphasis one step per stage', () => {
    const code = printDeck({ includeSteps: true }).slice(8, 11)
    expect(code.map(focused)).toEqual([[1], [2], [3]])
  })

  it('keeps each slide’s page number on all of its stages', () => {
    const slides = printDeck({ includeSteps: true })
    const numbers = slides.map(pageNumber)
    expect(numbers.every((n) => n !== undefined)).toBe(true)
    expect(numbers).toEqual(['1', '2', '2', '2', '3', '3', '3', '3', '4', '4', '4'])
  })

  it('hides an unreached step in print and does not let the frozen print copy show it', () => {
    expect(printCss).toMatch(/\.print-deck \.step-hidden\s*\{\s*visibility: hidden;\s*\}/)
    printDeck({ includeSteps: true })
    for (const element of document.querySelectorAll<HTMLElement>('.print-deck .step-hidden')) {
      expect(element.style.visibility).not.toBe('visible')
      expect(element.style.opacity).not.toBe('1')
    }
  })

  it('EXP-006: progress counts the pages printed, stages included', () => {
    const steps: ExportStep[] = []
    printDeck({ includeSteps: true }, (step) => void steps.push(step))
    const writes = steps.filter((step) => step.phase === 'write')
    expect(writes).toEqual(
      Array.from({ length: 11 }, (_, at) => ({ phase: 'write', page: at + 1, total: 11 })),
    )
  })

  it('puts each stage on its own notes sheet with its slide’s notes and number', () => {
    printDeck({
      includeSteps: true,
      layout: 'notes',
      source: '[title: Noted]\n[box x=5% y=40% w=40% step=1: Later]\n"""\nSay it slowly.\n"""\n',
    })
    const sheets = [...document.querySelectorAll('.print-deck .print-sheet-notes')]
    expect(sheets).toHaveLength(2)
    for (const sheet of sheets) {
      expect(sheet.querySelector('.print-notes')?.textContent).toContain('Say it slowly.')
      expect(sheet.querySelector('.print-handout-num')?.textContent).toBe('1 / 1')
    }
    expect(sheets.map((sheet) => sheet.querySelectorAll('.step-hidden').length)).toEqual([1, 0])
  })

  it('fills handout sheets with the stages in order, numbered by their slide', () => {
    printDeck({ includeSteps: true, layout: 'handout-4' })
    const sheets = [...document.querySelectorAll('.print-deck .print-sheet-handout')]
    expect(sheets).toHaveLength(3)
    const numbers = [...document.querySelectorAll('.print-deck .print-handout-num')].map(
      (n) => n.textContent,
    )
    expect(numbers).toEqual([
      '1 / 4',
      '2 / 4',
      '2 / 4',
      '2 / 4',
      '3 / 4',
      '3 / 4',
      '3 / 4',
      '3 / 4',
      '4 / 4',
      '4 / 4',
      '4 / 4',
    ])
    printDeck({ includeSteps: true, layout: 'handout-2' })
    expect(document.querySelectorAll('.print-deck .print-sheet-handout')).toHaveLength(6)
  })

  it('expands a skipped slide’s builds too when skipped slides are included', () => {
    const slides = printDeck({ includeSteps: true, source: SKIPPED })
    expect(slides).toHaveLength(13)
    expect(hidden(slides[11], 'backup')).toBe(true)
    expect(hidden(slides[12], 'backup')).toBe(false)
  })
})
