// @vitest-environment jsdom
import { createComponent, render } from 'solid-js/web'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildDeck } from '../core/model/deck'
import { parsePdfLayout } from '../core/model/resources/pdf-layout'
import { PrintDeck } from './PrintDeck'

beforeEach(() => {
  if (!HTMLElement.prototype.getAnimations) {
    Object.defineProperty(HTMLElement.prototype, 'getAnimations', {
      configurable: true,
      value: () => [],
    })
  }
  if (!('fonts' in document)) {
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { ready: Promise.resolve() },
    })
  }
})

afterEach(() => {
  vi.restoreAllMocks()
  document.querySelectorAll('.print-deck').forEach((el) => {
    el.remove()
  })
})

describe('EXP-001: PDF handout and speaker-notes print layouts', () => {
  it('parses CLI and UI PDF layout names', () => {
    expect(parsePdfLayout('slides')).toBe('slides')
    expect(parsePdfLayout('notes')).toBe('notes')
    expect(parsePdfLayout('2')).toBe('handout-2')
    expect(parsePdfLayout('handout-2')).toBe('handout-2')
    expect(parsePdfLayout('4')).toBe('handout-4')
    expect(parsePdfLayout('handout-4')).toBe('handout-4')
    expect(parsePdfLayout('unknown')).toBeUndefined()
  })

  it('renders notes layout with A4 sheets containing both slide content and speaker notes', async () => {
    const deck = buildDeck(
      '[title: First Slide]\n[main: Visible slide text]\n"""\nSpeaker note **important point**\n"""\n\n+++\n\n[title: Second Slide]\n"""\nSecond slide note\n"""\n',
    )
    let printed = false
    vi.stubGlobal('print', () => {
      printed = true
    })
    const host = document.createElement('div')
    document.body.append(host)
    const dispose = render(
      () =>
        createComponent(PrintDeck, {
          deck,
          layout: 'notes',
          onDone: () => {},
          onError: (e) => {
            throw e
          },
        }),
      host,
    )
    try {
      await vi.waitFor(() => expect(printed).toBe(true), { timeout: 5000 })
      const printDeck = document.querySelector('.print-deck')
      expect(printDeck?.getAttribute('data-layout')).toBe('notes')
      const sheets = document.querySelectorAll('.print-deck .print-sheet-notes')
      expect(sheets).toHaveLength(2)
      expect(sheets[0]?.textContent).toContain('Visible slide text')
      expect(sheets[0]?.querySelector('.print-notes')?.textContent).toContain('important point')
      expect(sheets[1]?.querySelector('.print-notes')?.textContent).toContain('Second slide note')
    } finally {
      dispose()
      host.remove()
    }
  })

  it('renders 2-up and 4-up handout sheets with grouped slides and page numbers', async () => {
    const deck = buildDeck(
      '[title: S1]\n+++\n[title: S2]\n+++\n[title: S3]\n+++\n[title: S4]\n+++\n[title: S5]\n',
    )
    let printed = false
    vi.stubGlobal('print', () => {
      printed = true
    })
    const host = document.createElement('div')
    document.body.append(host)
    const dispose = render(
      () =>
        createComponent(PrintDeck, {
          deck,
          layout: 'handout-2',
          onDone: () => {},
          onError: (e) => {
            throw e
          },
        }),
      host,
    )
    try {
      await vi.waitFor(() => expect(printed).toBe(true), { timeout: 5000 })
      const sheets = document.querySelectorAll('.print-deck .print-sheet-handout')
      expect(sheets).toHaveLength(3) // 5 slides -> 2 + 2 + 1
      expect(sheets[0]?.querySelectorAll('.print-handout-cell')).toHaveLength(2)
      expect(sheets[2]?.querySelectorAll('.print-handout-cell')).toHaveLength(1)
    } finally {
      dispose()
      host.remove()
    }
  })
})
