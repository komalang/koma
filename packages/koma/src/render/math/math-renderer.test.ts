import { expect, it, vi } from 'vitest'
import type { MathDrawing, MathEngine } from './math-engine'
import { createMathRenderer, MATH_CACHE_LIMIT, MathCancelledError } from './math-renderer'

const drawing = (text: string): MathDrawing => ({ format: 'svg', markup: text, ratio: 2 })

it('RND-003: cache instances fix engine options, bound results and share concurrent requests', async () => {
  const render = vi.fn(async ({ tex, display }) => drawing(`${tex}:${display}`))
  const load = vi.fn(async (): Promise<MathEngine> => ({ id: 'fixed-font-options', render }))
  const draw = createMathRenderer(load, 2)
  expect(Object.isFrozen(draw)).toBe(true)
  expect(Object.isFrozen(draw.profile)).toBe(true)
  const a = draw({ tex: 'x', display: false })
  expect(draw({ tex: 'x', display: false })).toBe(a)
  expect(Object.isFrozen(await a)).toBe(true)
  await draw({ tex: 'x', display: true })
  await draw({ tex: 'y', display: false })
  await draw({ tex: 'x', display: false })
  expect(load).toHaveBeenCalledTimes(1)
  expect(render).toHaveBeenCalledTimes(4)
  const other = createMathRenderer(async () => ({
    id: 'other-font',
    render: async () => drawing('other'),
  }))
  expect((await other({ tex: 'x', display: false })).markup).toBe('other')
})

it('RND-003: captures caller input while loading and allows explicit retry after failures', async () => {
  let ready: ((engine: MathEngine) => void) | undefined
  const load = vi.fn(
    () =>
      new Promise<MathEngine>((resolve) => {
        ready = resolve
      }),
  )
  const draw = createMathRenderer(load)
  const request = { tex: 'first', display: false }
  const pending = draw(request)
  request.tex = 'later'
  await Promise.resolve()
  ready?.({ id: 'delayed', render: async ({ tex }) => drawing(tex) })
  expect((await pending).markup).toBe('first')

  const fail = vi
    .fn<() => Promise<MathEngine>>()
    .mockRejectedValueOnce(new Error('load failed'))
    .mockResolvedValue({ id: 'recovered', render: async () => drawing('ok') })
  const retry = createMathRenderer(fail)
  await expect(retry({ tex: 'x', display: true })).rejects.toThrow('load failed')
  expect((await retry({ tex: 'x', display: true })).markup).toBe('ok')
  expect(fail).toHaveBeenCalledTimes(2)
})

it('RND-004: a rejected drawing does not poison the cache', async () => {
  const render = vi
    .fn()
    .mockRejectedValueOnce(new Error('conversion failed'))
    .mockResolvedValue(drawing('recovered'))
  const draw = createMathRenderer(async () => ({ id: 'fixed', render }), 1)
  await expect(draw({ tex: 'x', display: false })).rejects.toThrow('conversion failed')
  expect((await draw({ tex: 'x', display: false })).markup).toBe('recovered')
  expect(() => createMathRenderer(async () => ({ id: 'fixed', render }), 0)).toThrow('capacity')
})

it('RND-004: an evicted older failure cannot discard a newer request for the same source', async () => {
  let rejectOld: ((reason: Error) => void) | undefined
  const old = new Promise<MathDrawing>((_, reject) => {
    rejectOld = reject
  })
  const render = vi
    .fn()
    .mockReturnValueOnce(old)
    .mockResolvedValueOnce(drawing('other'))
    .mockResolvedValueOnce(drawing('new'))
  const draw = createMathRenderer(async () => ({ id: 'fixed', render }), 1)
  const first = draw({ tex: 'x', display: true })
  await draw({ tex: 'y', display: true })
  const newer = draw({ tex: 'x', display: true })
  rejectOld?.(new Error('old request failed'))
  await expect(first).rejects.toThrow('old request failed')
  expect(draw({ tex: 'x', display: true })).toBe(newer)
  expect((await newer).markup).toBe('new')
  expect(render).toHaveBeenCalledTimes(3)
})

it('RND-003: drawing many formulas gives clicks and painting a turn in between', async () => {
  const busy = (ms: number) => {
    const until = performance.now() + ms
    while (performance.now() < until) {}
  }
  const render = vi.fn(async ({ tex }: { tex: string }) => {
    busy(3)
    return drawing(tex)
  })
  const draw = createMathRenderer(async () => ({ id: 'fixed', render }), 64)
  let drawnBeforeTurn = -1
  const channel = new MessageChannel()
  channel.port1.onmessage = () => {
    drawnBeforeTurn = render.mock.calls.length
    channel.port1.close()
  }
  const all = Promise.all(
    Array.from({ length: 20 }, (_, i) => draw({ tex: `x_${i}`, display: true })),
  )
  channel.port2.postMessage(undefined)
  await all
  expect(drawnBeforeTurn).toBeGreaterThanOrEqual(0)
  expect(drawnBeforeTurn).toBeLessThan(20)
})

it('PRS-002 RND-003: formulas a view stopped wanting are never drawn; ones still wanted are', async () => {
  const render = vi.fn(async ({ tex }: { tex: string }) => drawing(tex))
  const draw = createMathRenderer(async () => ({ id: 'fixed', render }), 64)
  let live = true
  const current = () => live
  const asked = Array.from({ length: 10 }, (_, i) =>
    draw({ tex: `x_${i}`, display: false }, { current }),
  )
  // Another view still wants this one, so it is drawn even though the first view went away.
  const shared = draw({ tex: 'x_9', display: false })
  live = false
  const settled = await Promise.allSettled(asked)
  expect(render.mock.calls.map(([request]) => request.tex)).toEqual(['x_9'])
  expect(settled.slice(0, 9).every((result) => result.status === 'rejected')).toBe(true)
  expect((settled[0] as PromiseRejectedResult).reason).toBeInstanceOf(MathCancelledError)
  expect((await shared).markup).toBe('x_9')
  // A cancelled formula is not cached as a failure: asking again draws it.
  expect((await draw({ tex: 'x_0', display: false })).markup).toBe('x_0')
  expect(render).toHaveBeenCalledTimes(2)
})

it('PRS-002 RND-003: the default cache holds a math-heavy deck without evicting it while preparing', async () => {
  expect(MATH_CACHE_LIMIT).toBeGreaterThanOrEqual(2048)
  const render = vi.fn(async ({ tex }: { tex: string }) => drawing(tex))
  const draw = createMathRenderer(async () => ({ id: 'fixed', render }))
  const deck = Array.from({ length: 600 }, (_, i) => ({ tex: `y_{${i}}`, display: false }))
  await Promise.all(deck.map((request) => draw(request)))
  await Promise.all(deck.map((request) => draw(request)))
  expect(render).toHaveBeenCalledTimes(600)
  for (const request of deck) expect(draw.peek?.(request)?.markup).toBe(request.tex)
})
