// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { renderMath } from './math'
import { cancelMath, requireMath, typesetMath } from './math-dom'
import type { MathDrawing, MathRenderer } from './math-engine'

const svg = (text: string): MathDrawing => ({
  format: 'svg',
  markup: `<svg xmlns="http://www.w3.org/2000/svg"><title>${text}</title><path d="M0 0"/></svg>`,
  ratio: 1,
})
function delayed(font = 'newcm'): {
  renderer: MathRenderer
  calls: { tex: string; resolve(value: MathDrawing): void; reject(error: Error): void }[]
} {
  const calls: { tex: string; resolve(value: MathDrawing): void; reject(error: Error): void }[] = []
  const draw = vi.fn(
    ({ tex }: { tex: string }) =>
      new Promise<MathDrawing>((resolve, reject) => calls.push({ tex, resolve, reject })),
  )
  return {
    renderer: Object.assign(draw, { profile: { engine: 'fixture', font, options: 'fixed' } }),
    calls,
  }
}
function host(renderer: MathRenderer, tex = 'x') {
  const root = document.createElement('div')
  root.innerHTML = renderMath(tex, false, renderer)
  document.body.append(root)
  return root
}
afterEach(() => document.body.replaceChildren())

it('RND-003 RND-004: HTML markers preserve every captured UTF-16 code unit before engine validation', async () => {
  const { renderer, calls } = delayed()
  const tex = '\uFEFF\r\n"<&\u0000\uD800\uDC00\uD800'
  const root = host(renderer, tex)
  const actual = typesetMath(root, { renderer })
  expect(calls[0]?.tex).toBe(tex)
  calls[0]?.resolve(svg('fixture'))
  expect((await actual).issues).toEqual([])
  expect(root.querySelector('.math-render')?.getAttribute('aria-label')).toBe(tex)
})

it('RND-003: delayed formulas complete independently with exact source and accessible fallback', async () => {
  const { renderer, calls } = delayed()
  const root = host(renderer, 'x😀')
  root.innerHTML += renderMath('y', true, renderer)
  const pending = typesetMath(root, { renderer })
  expect(root.querySelector('svg')).toBeNull()
  expect(root.textContent).toBe('x😀y')
  calls[1]?.resolve(svg('second'))
  await Promise.resolve()
  calls[0]?.resolve(svg('first'))
  expect(await pending).toEqual({ issues: [], cancelled: false })
  expect([...root.querySelectorAll('svg title')].map((node) => node.textContent)).toEqual([
    'first',
    'second',
  ])
  expect(root.querySelector('[data-math-tex]')?.getAttribute('aria-label')).toBe('x😀')
  expect(root.querySelector('[aria-busy]')).toBeNull()
  expect(root.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true')
})

it.each(['attribute ABA', 'remove ABA', 'ancestor move', 'disconnected'])(
  'RND-014: rejects stale target history: %s',
  async (kind) => {
    const { renderer, calls } = delayed()
    const root = host(renderer)
    const target = root.firstElementChild
    if (!target) throw Error('Fixture target missing')
    const pending = typesetMath(root, { renderer })
    if (kind === 'attribute ABA') {
      target.setAttribute('data-math-tex', JSON.stringify('y'))
      target.setAttribute('data-math-tex', JSON.stringify('x'))
    }
    if (kind === 'remove ABA') {
      target.remove()
      root.append(target)
    }
    if (kind === 'ancestor move') {
      const inner = document.createElement('div')
      root.append(inner)
      inner.append(target)
    }
    if (kind === 'disconnected') root.remove()
    calls[0]?.resolve(svg('old'))
    expect((await pending).cancelled).toBe(true)
    expect(target.querySelector('svg')).toBeNull()
  },
)

it('RND-014: a new document/view lease cancels a previous request without waiting for its font', async () => {
  const { renderer, calls } = delayed()
  const root = host(renderer)
  const old = typesetMath(root, { renderer })
  const newer = typesetMath(root, { renderer })
  expect((await old).cancelled).toBe(true)
  calls[1]?.resolve(svg('new'))
  expect((await newer).cancelled).toBe(false)
  calls[0]?.resolve(svg('old'))
  await Promise.resolve()
  expect(root.querySelector('title')?.textContent).toBe('new')
})

it.each(['dispose', 'abort', 'owner changed'])(
  'RND-014 EXP-001: cancellation preserves source: %s',
  async (kind) => {
    const { renderer, calls } = delayed()
    const root = host(renderer)
    const signal = new AbortController()
    let owner = true
    const pending = typesetMath(root, { renderer, signal: signal.signal, current: () => owner })
    if (kind === 'dispose') cancelMath(root)
    if (kind === 'abort') signal.abort()
    if (kind === 'owner changed') owner = false
    if (kind !== 'owner changed') expect((await pending).cancelled).toBe(true)
    calls[0]?.resolve(svg('late'))
    expect((await pending).cancelled).toBe(true)
    expect(root.textContent).toBe('x')
    expect(root.querySelector('svg')).toBeNull()
  },
)

it('RND-003: profile and renderer instances cannot share a ready DOM result', async () => {
  const a = delayed('stix2'),
    b = delayed('fira')
  const root = host(a.renderer)
  const old = typesetMath(root, { renderer: a.renderer })
  root.innerHTML = renderMath('x', false, b.renderer)
  const next = typesetMath(root, { renderer: b.renderer })
  b.calls[0]?.resolve(svg('fira'))
  expect((await next).cancelled).toBe(false)
  a.calls[0]?.resolve(svg('stix'))
  expect((await old).cancelled).toBe(true)
  expect(root.querySelector('title')?.textContent).toBe('fira')
  const replacement = delayed('fira')
  const sameProfile = typesetMath(root, { renderer: replacement.renderer })
  expect(replacement.calls).toHaveLength(1)
  replacement.calls[0]?.resolve(svg('new instance'))
  await sameProfile
  expect(root.querySelector('title')?.textContent).toBe('new instance')
})

it('RND-004 EXP-004: source remains visible on failure and a detached output barrier rejects', async () => {
  const { renderer, calls } = delayed()
  const root = document.createDocumentFragment()
  const element = document.createElement('div')
  element.innerHTML = renderMath('original', false, renderer)
  root.append(element)
  const output = requireMath(root, { renderer })
  calls[0]?.reject(Error('font unavailable'))
  await expect(output).rejects.toThrow('font unavailable')
  expect(root.textContent).toBe('original')
  expect(root.querySelector('[aria-invalid]')?.getAttribute('aria-description')).toBe(
    'font unavailable',
  )
  expect(root.querySelector('svg')).toBeNull()
})
