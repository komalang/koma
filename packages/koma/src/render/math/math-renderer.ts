import type { MathFont } from '../../core/lang/css/theme-settings'
import {
  type MathDrawing,
  type MathEngine,
  type MathProfile,
  type MathRenderer,
  type MathRequest,
  mathLookKey,
} from './math-engine'

/** How long formulas are drawn in one go before input and painting have their turn. */
const SLICE_MS = 8

/** The next task, after input and painting waiting now; not clamped as a nested timeout is. */
const nextTask = () =>
  new Promise<void>((resolve) => {
    const channel = new MessageChannel()
    channel.port1.onmessage = () => {
      channel.port1.close()
      resolve()
    }
    channel.port2.postMessage(undefined)
  })

/** Formulas start drawing one at a time, in the order asked, whichever renderer draws them. */
let queue: Promise<void> = Promise.resolve()
let sliceStarted = 0

/**
 * Starts a drawing in its turn, giving the rest of the page a turn after every 8 ms of drawing,
 * so a deck's formulas never hold a click or a frame for long. A drawing that waits on something
 * else holds up none after it.
 */
function inTurn<T>(draw: () => Promise<T>): Promise<T> {
  const turn = queue.then(async () => {
    if (performance.now() - sliceStarted < SLICE_MS) return
    await nextTask()
    sliceStarted = performance.now()
  })
  queue = turn
  return turn.then(draw)
}

/** Bounded promise sharing, without document state or a mutable global engine switch. */
export function createMathRenderer(
  load: () => Promise<MathEngine>,
  limit = 256,
  profile: MathProfile = { engine: 'internal', font: 'fixed', options: 'fixed' },
): MathRenderer {
  if (!Number.isInteger(limit) || limit < 1) throw new Error('Invalid math cache capacity')
  const cache = new Map<string, Promise<MathDrawing>>()
  // Drawings whose promise has resolved, kept exactly as long as their cache entry.
  const drawn = new WeakMap<Promise<MathDrawing>, MathDrawing>()
  let loading: Promise<MathEngine> | undefined
  const keyOf = (request: MathRequest) => {
    const look = request.look && Object.freeze({ bold: request.look.bold, face: request.look.face })
    const captured = Object.freeze({ tex: request.tex, display: request.display, look })
    return { captured, key: JSON.stringify([captured.tex, captured.display, mathLookKey(look)]) }
  }
  const hit = (key: string) => {
    const result = cache.get(key)
    if (result) {
      cache.delete(key)
      cache.set(key, result)
    }
    return result
  }
  const draw = (request: MathRequest): Promise<MathDrawing> => {
    const { captured, key } = keyOf(request)
    const cached = hit(key)
    if (cached) return cached
    loading ??= Promise.resolve()
      .then(load)
      .catch((error) => {
        loading = undefined
        throw error
      })
    const result = loading
      .then((engine) => inTurn(() => engine.render(captured)))
      .then((drawing) => {
        const frozen = Object.freeze(drawing)
        drawn.set(result, frozen)
        return frozen
      })
    cache.set(key, result)
    if (cache.size > limit) {
      const oldest = cache.keys().next().value
      if (oldest !== undefined) cache.delete(oldest)
    }
    void result.catch(() => {
      if (cache.get(key) === result) cache.delete(key)
    })
    return result
  }
  const peek = (request: MathRequest): MathDrawing | undefined => {
    const { key } = keyOf(request)
    const result = cache.get(key)
    const drawing = result && drawn.get(result)
    if (!result || !drawing || drawing.error) return undefined
    hit(key)
    return drawing
  }
  return Object.freeze(Object.assign(draw, { profile: Object.freeze({ ...profile }), peek }))
}

/** Shared derived drawing for slide views, live CodeMirror widgets and exports. */
export const drawMath = createMathRenderer(
  async () => {
    const [engine, font] = await Promise.all([
      import('./mathjax-svg'),
      import('./mathjax-fira-font'),
    ])
    return engine.createMathJaxSvgEngine(new font.LocalFiraFont(), 'fira')
  },
  256,
  { engine: 'mathjax4-svg', font: 'fira+mhchem', options: 'isolated-v2-em' },
)

const stix2 = createMathRenderer(
  async () => {
    const [engine, font] = await Promise.all([
      import('./mathjax-svg'),
      import('./mathjax-stix2-font'),
    ])
    return engine.createMathJaxSvgEngine(new font.LocalStix2Font(), 'stix2')
  },
  256,
  { engine: 'mathjax4-svg', font: 'stix2+mhchem', options: 'isolated-v2-em' },
)

const newcm = createMathRenderer(
  async () => {
    const [engine, font] = await Promise.all([
      import('./mathjax-svg'),
      import('./mathjax-newcm-font'),
    ])
    return engine.createMathJaxSvgEngine(new font.LocalNewcmFont(), 'newcm')
  },
  256,
  { engine: 'mathjax4-svg', font: 'newcm+mhchem', options: 'isolated-v2-em' },
)

/** A finite, explicit theme contract; body font families never select the math font. */
export const mathRendererFor = (font: MathFont = 'fira'): MathRenderer => {
  if (font === 'fira') return drawMath
  if (font === 'stix2') return stix2
  if (font === 'newcm') return newcm
  throw new Error('Unsupported math font')
}
