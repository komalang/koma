import type { MathFont } from '../../core/lang/css/theme-settings'
import {
  type MathDrawing,
  type MathEngine,
  type MathProfile,
  type MathRenderer,
  type MathRequest,
  mathLookKey,
} from './math-engine'

/** Bounded promise sharing, without document state or a mutable global engine switch. */
export function createMathRenderer(
  load: () => Promise<MathEngine>,
  limit = 256,
  profile: MathProfile = { engine: 'internal', font: 'fixed', options: 'fixed' },
): MathRenderer {
  if (!Number.isInteger(limit) || limit < 1) throw new Error('Invalid math cache capacity')
  const cache = new Map<string, Promise<MathDrawing>>()
  let loading: Promise<MathEngine> | undefined
  const draw = (request: MathRequest): Promise<MathDrawing> => {
    const look = request.look && Object.freeze({ bold: request.look.bold, face: request.look.face })
    const captured = Object.freeze({ tex: request.tex, display: request.display, look })
    const key = JSON.stringify([captured.tex, captured.display, mathLookKey(look)])
    const hit = cache.get(key)
    if (hit) {
      cache.delete(key)
      cache.set(key, hit)
      return hit
    }
    loading ??= Promise.resolve()
      .then(load)
      .catch((error) => {
        loading = undefined
        throw error
      })
    const result = loading
      .then((engine) => engine.render(captured))
      .then((drawing) => Object.freeze(drawing))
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
  return Object.freeze(Object.assign(draw, { profile: Object.freeze({ ...profile }) }))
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
