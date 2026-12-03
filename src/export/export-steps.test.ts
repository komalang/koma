// @vitest-environment jsdom
import { createComponent } from 'solid-js'
import { render } from 'solid-js/web'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { buildDeck } from '../core/model/deck'
import { buildHtml } from './html'
import { PrintDeck } from './PrintDeck'
import type { ExportStep } from './progress'

const originalFonts = Object.getOwnPropertyDescriptor(document, 'fonts')
const originalAnimations = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'getAnimations')
let stop = () => {}
const deck = buildDeck('[title: One]\n+++\n[title: Two]\n+++\n[title: Three]\n', undefined)
const turn = async () => {
  for (let i = 0; i < 20; i++) await new Promise((resolve) => setTimeout(resolve, 0))
}

beforeEach(() => {
  Object.defineProperty(document, 'fonts', {
    configurable: true,
    value: { load: vi.fn().mockResolvedValue([]), ready: Promise.resolve() },
  })
  Object.defineProperty(HTMLElement.prototype, 'getAnimations', {
    configurable: true,
    value: () => [],
  })
})
afterEach(() => {
  stop()
  stop = () => {}
  vi.restoreAllMocks()
  document.body.replaceChildren()
  if (originalFonts) Object.defineProperty(document, 'fonts', originalFonts)
  else Reflect.deleteProperty(document, 'fonts')
  if (originalAnimations)
    Object.defineProperty(HTMLElement.prototype, 'getAnimations', originalAnimations)
  else Reflect.deleteProperty(HTMLElement.prototype, 'getAnimations')
})

const writes = (total: number): ExportStep[] =>
  Array.from({ length: total }, (_, at) => ({ phase: 'write', page: at + 1, total }))

it('EXP-006: an HTML export reports each page it writes, then putting the file together', async () => {
  const steps: ExportStep[] = []
  const html = await buildHtml(deck, {
    title: 'Fictional',
    progress: (step) => void steps.push(step),
  })
  expect(steps).toEqual([...writes(3), { phase: 'finish' }])
  expect(html).toContain('Three')
})

it('EXP-006: an HTML export waits while its progress holds it', async () => {
  const steps: ExportStep[] = []
  let release = () => {}
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  const pending = buildHtml(deck, {
    title: 'Fictional',
    progress: (step) => {
      steps.push(step)
      if (step.phase === 'write' && step.page === 2) return held
    },
  })
  await turn()
  expect(steps).toEqual(writes(3).slice(0, 2))
  release()
  await pending
  expect(steps).toEqual([...writes(3), { phase: 'finish' }])
})

it('EXP-006: a PDF export reports each page it draws, then the wait, then that it is drawn', async () => {
  const print = vi.spyOn(window, 'print').mockImplementation(() => {})
  const steps: (ExportStep | 'drawn')[] = []
  const root = document.createElement('div')
  document.body.append(root)
  stop = render(
    () =>
      createComponent(PrintDeck, {
        deck,
        progress: (step) => void steps.push(step),
        onDrawn: () => steps.push('drawn'),
        onError: () => {},
        onDone: () => {},
      }),
    root,
  )
  await turn()
  expect(steps).toEqual([...writes(3), { phase: 'finish' }, 'drawn'])
  expect(print).toHaveBeenCalledTimes(1)
  expect(document.querySelectorAll('.print-deck .slide')).toHaveLength(3)
})

it('EXP-006: without a listener the PDF pages are drawn at once, as before', () => {
  vi.spyOn(window, 'print').mockImplementation(() => {})
  const root = document.createElement('div')
  document.body.append(root)
  stop = render(
    () => createComponent(PrintDeck, { deck, onError: () => {}, onDone: () => {} }),
    root,
  )
  expect(document.querySelectorAll('.print-deck .slide')).toHaveLength(3)
})
