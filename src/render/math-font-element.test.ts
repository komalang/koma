// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { readElementStyle } from '../core/lang/css/element-style'
import { readText } from '../core/lang/text'
import type { MathDrawing, MathRenderer } from './math/math-engine'

/** Each font's renderer draws a picture titled by its font, so a test sees which one drew. */
const fake = (font: string): MathRenderer =>
  Object.assign(
    vi.fn(
      async ({ tex }: { tex: string }): Promise<MathDrawing> => ({
        format: 'svg',
        markup: `<svg xmlns="http://www.w3.org/2000/svg"><title>${font}:${tex}</title></svg>`,
        ratio: 1,
      }),
    ),
    { profile: { engine: 'fixture', font, options: 'fixed' } },
  )
const renderers = vi.hoisted(() => new Map<string, MathRenderer>())
vi.mock('./math/math-renderer', () => {
  const of = (font: string) => {
    const renderer = renderers.get(font) ?? fake(font)
    renderers.set(font, renderer)
    return renderer
  }
  return { drawMath: of('fira'), mathRendererFor: (font = 'fira') => of(font) }
})
const { renderMath } = await import('./math/math')
const { mathFontOf, stampMathLooks, typesetMath } = await import('./math/math-dom')
const { mathRendererFor } = await import('./math/math-renderer')

afterEach(() => {
  document.head.replaceChildren()
  document.body.replaceChildren()
})

const drawnBy = (root: ParentNode) =>
  [...root.querySelectorAll('.math-render svg title')].map((title) => title.textContent)

it('RND-003 LANG-004: --math-font takes fira, stix2 or newcm and reports any other value as bad-value', () => {
  for (const font of ['fira', 'stix2', 'newcm', 'FIRA', 'NewCM'])
    expect(readElementStyle(`--math-font: ${font}`).problems).toEqual([])
  expect(readElementStyle('--math-font: fira').css).toBe('--math-font:fira')
  for (const value of ['comic', 'cm', '"newcm"', '12px'])
    expect(readElementStyle(`--math-font: ${value}`).problems).toEqual([
      'Invalid element style value: --math-font',
    ])
  const findings = readText('[box style="--math-font: comic": $\\omega$]\n').findings
  expect(findings.map(({ code, detail }) => [code, detail])).toEqual([
    ['bad-value', 'style: Invalid element style value: --math-font'],
  ])
  expect(mathFontOf(' stix2 ')).toBe('stix2')
  expect(mathFontOf('newcm')).toBe('newcm')
  expect(mathFontOf('comic')).toBeUndefined()
})

it('RND-003: each formula is drawn in the innermost --math-font around it, and the view font elsewhere', async () => {
  const view = mathRendererFor('stix2')
  document.head.innerHTML = '<style>.figure-math { --math-font: fira }</style>'
  const root = document.createElement('div')
  root.innerHTML = `${renderMath('a', false, view)}
    <div style="--math-font: fira">${renderMath('b', false, view)}
      <div><p>${renderMath('c', false, view)}</p></div>
      <div style="--math-font: stix2">${renderMath('d', false, view)}</div>
      <div style="--math-font: newcm">${renderMath('g', false, view)}</div>
    </div>
    <div class="figure-math">${renderMath('e', false, view)}</div>
    <div style="--math-font: comic">${renderMath('f', false, view)}</div>`
  document.body.append(root)
  expect(await typesetMath(root, { renderer: view })).toEqual({ issues: [], cancelled: false })
  expect(drawnBy(root)).toEqual([
    'stix2:a',
    'fira:b',
    'fira:c',
    'stix2:d',
    'newcm:g',
    'fira:e',
    'stix2:f',
  ])
  // What each drawing was made for, which PowerPoint reads to draw it again.
  expect(
    [...root.querySelectorAll<HTMLElement>('.math-render')].map((m) => m.dataset.mathFont ?? ''),
  ).toEqual(['', 'fira', 'fira', 'stix2', 'newcm', 'fira', ''])
})

it('RND-003: a changed --math-font redraws a formula that was ready in the other font', async () => {
  const view = mathRendererFor('stix2')
  const root = document.createElement('div')
  root.innerHTML = `<div>${renderMath('x', false, view)}</div>`
  document.body.append(root)
  await typesetMath(root, { renderer: view })
  expect(drawnBy(root)).toEqual(['stix2:x'])
  root.querySelector('div')?.style.setProperty('--math-font', 'fira')
  await typesetMath(root, { renderer: view })
  expect(drawnBy(root)).toEqual(['fira:x'])
})

it('RND-003 EXP-004: a detached export copy keeps the font its laid-out page gave each formula', async () => {
  const view = mathRendererFor('stix2')
  const markup = `<div style="--math-font: fira">${renderMath('y', false, view)}</div>${renderMath('z', false, view)}`
  const laidOut = document.createElement('div')
  laidOut.innerHTML = markup
  document.body.append(laidOut)
  const detached = document.createElement('template')
  detached.innerHTML = markup
  stampMathLooks(laidOut, detached.content)
  await typesetMath(detached.content, { renderer: view })
  expect(drawnBy(detached.content)).toEqual(['fira:y', 'stix2:z'])
})
