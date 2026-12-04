// @vitest-environment jsdom
import { createComponent, createSignal } from 'solid-js'
import { render } from 'solid-js/web'
import { afterEach, expect, it, vi } from 'vitest'
import { buildDeck } from '../core/model/deck'
import { mathSource } from '../render/math/math'
import type { MathDrawing, MathRenderer } from '../render/math/math-engine'
import { buildHtml } from './html'
import { PrintDeck } from './PrintDeck'

const drawing: MathDrawing = {
  format: 'svg',
  markup: '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0"/></svg>',
  ratio: 1,
}
function delayed() {
  const calls: { tex: string; resolve(value: MathDrawing): void }[] = []
  const renderer: MathRenderer = Object.assign(
    ({ tex }: { tex: string }) =>
      new Promise<MathDrawing>((resolve) => calls.push({ tex, resolve })),
    { profile: { engine: 'fixture', font: 'newcm', options: 'fixed' } },
  )
  return { renderer, calls }
}
const deck = (tex = 'x') =>
  buildDeck(`[box: Before $${tex}$ after]\n"""\nPrivate note\n"""`, undefined)
const turn = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve()
}
let dispose = () => {}
const animations = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'getAnimations')
const fonts = Object.getOwnPropertyDescriptor(document, 'fonts')
afterEach(() => {
  dispose()
  dispose = () => {}
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  if (animations) Object.defineProperty(HTMLElement.prototype, 'getAnimations', animations)
  else Reflect.deleteProperty(HTMLElement.prototype, 'getAnimations')
  if (fonts) Object.defineProperty(document, 'fonts', fonts)
  else Reflect.deleteProperty(document, 'fonts')
  document.body.replaceChildren()
  for (const node of document.querySelectorAll('[data-snapshot-fixture]')) node.remove()
  delete document.documentElement.dataset.deckTheme
})

it('EXP-004 RND-003: HTML waits for its captured formulas and emits standalone SVG without notes', async () => {
  const { renderer, calls } = delayed()
  const sheet = document.createElement('style')
  sheet.dataset.snapshotFixture = ''
  sheet.textContent = '.slide { --snapshot-token: before; }'
  document.head.append(sheet)
  document.documentElement.dataset.deckTheme = 'captured'
  const original = deck()
  const before = structuredClone(original)
  const pending = buildHtml(original, { title: 'Snapshot', mathRenderer: renderer })
  let complete = false
  void pending.then(() => {
    complete = true
  })
  await turn()
  expect(calls.map((call) => call.tex)).toEqual(['x'])
  expect(complete).toBe(false)
  sheet.textContent = '.slide { --snapshot-token: after; }'
  document.documentElement.dataset.deckTheme = 'later'
  deck('y')
  calls[0]?.resolve(drawing)
  const html = await pending
  const result = new DOMParser().parseFromString(html, 'text/html')
  const formula = result.querySelector<HTMLElement>('.math-render')
  expect(formula && mathSource(formula)).toBe('x')
  expect(formula?.dataset.mathStatus).toBe('ready')
  expect(formula?.querySelector('svg path')).not.toBeNull()
  expect(result.querySelector('[data-math-status="pending"],.katex')).toBeNull()
  expect(result.body.textContent).not.toContain('Private note')
  expect(result.documentElement.dataset.deckTheme).toBe('captured')
  expect(result.head.textContent).toContain('--snapshot-token: before')
  expect(result.head.textContent).not.toContain('--snapshot-token: after')
  expect(original).toEqual(before)
})

it('EXP-004 RND-004: cancelled or failed formulas reject HTML instead of exporting an empty success', async () => {
  const { renderer, calls } = delayed()
  const controller = new AbortController()
  const pending = buildHtml(deck(), {
    title: 'Snapshot',
    mathRenderer: renderer,
    signal: controller.signal,
  })
  await turn()
  controller.abort()
  await expect(pending).rejects.toThrow(/cancel/i)
  calls[0]?.resolve(drawing)
  const failure = buildHtml(deck('y'), { title: 'Snapshot', mathRenderer: renderer })
  await turn()
  calls[1]?.resolve({ ...drawing, error: 'Unavailable glyph' })
  await expect(failure).rejects.toThrow('Unavailable glyph')
})

it('EXP-004 RND-003 RND-004: the real engine produces local paths and rejects unsupported document references', async () => {
  const html = await buildHtml(deck('x^2'), { title: 'Real engine' })
  const result = new DOMParser().parseFromString(html, 'text/html')
  expect(result.querySelector('.math-render svg path')).not.toBeNull()
  expect(result.querySelector('.math-render use,.math-render image,.katex')).toBeNull()
  await expect(buildHtml(deck('\\ref{item}'), { title: 'Reference' })).rejects.toThrow(/reference/i)
  await expect(buildHtml(deck('日本'), { title: 'Glyph' })).rejects.toThrow(/glyph/i)
})

function mountPrint(renderer: MathRenderer, onError = vi.fn()) {
  Object.defineProperty(HTMLElement.prototype, 'getAnimations', {
    configurable: true,
    value: () => [],
  })
  Object.defineProperty(document, 'fonts', {
    configurable: true,
    value: { ready: Promise.resolve() },
  })
  const print = vi.spyOn(window, 'print').mockImplementation(() => {})
  const onDone = vi.fn()
  const [source, change] = createSignal(deck())
  const host = document.createElement('div')
  document.body.append(host)
  dispose = render(
    () =>
      createComponent(PrintDeck, {
        get deck() {
          return source()
        },
        mathRenderer: renderer,
        onError,
        onDone,
      }),
    host,
  )
  return { print, onError, onDone, change }
}

it('EXP-001 RND-003: the actual print component waits for math in the mounted snapshot', async () => {
  const { renderer, calls } = delayed()
  const { print, change } = mountPrint(renderer)
  expect(print).not.toHaveBeenCalled()
  expect(calls.map((call) => call.tex)).toEqual(['x'])
  change(deck('y'))
  calls[0]?.resolve(drawing)
  await turn()
  expect(print).toHaveBeenCalledOnce()
  const formula = document.querySelector<HTMLElement>('.print-deck .math-render')
  expect(formula && mathSource(formula)).toBe('x')
  expect(formula?.dataset.mathStatus).toBe('ready')
  expect(document.querySelector('.print-deck')?.textContent).not.toContain('Private note')
})

it('EXP-001 RND-004: print failure is reported and disposal cannot print a late result', async () => {
  const first = delayed()
  const failed = mountPrint(first.renderer)
  first.calls[0]?.resolve({ ...drawing, error: 'Font failed' })
  await turn()
  expect(failed.print).not.toHaveBeenCalled()
  expect(failed.onError).toHaveBeenCalledOnce()
  expect(failed.onDone).toHaveBeenCalledOnce()
  expect(document.querySelector('.print-deck')).toBeNull()
  dispose()
  failed.print.mockRestore()
  const second = delayed()
  const stopped = mountPrint(second.renderer)
  dispose()
  second.calls[0]?.resolve(drawing)
  await turn()
  expect(stopped.print).not.toHaveBeenCalled()
  expect(stopped.onError).not.toHaveBeenCalled()
})
