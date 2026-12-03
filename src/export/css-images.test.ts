// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { buildDeck } from '../core/model/deck'
import { renderSlide } from '../render/slide'
import { cssImageUrls, requireCssImages } from '../render/styles/css-images'
import { inlineCssImages } from './css-images'
import { buildHtml } from './html'
import { measureSlides } from './measure'
import { assertExportable } from './validation'

afterEach(() => {
  vi.unstubAllGlobals()
  document.body.replaceChildren()
})
const source = '===\ncss: |\n  page{background-image:url(assets/bg.svg)}\n===\n[title: Fictional]\n'
const deck = () => buildDeck(source, undefined)
const images = Object.assign(new Map([['assets/bg.svg', 'blob:owned-image']]), { localOnly: true })
it('AST-003 EXP-004: raw URLs cannot fall back to network when an owned asset is missing', async () => {
  const missing = Object.assign(new Map<string, string>(), { localOnly: true })
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  expect(() =>
    assertExportable(deck(), undefined, { images: missing, base: 'https://example.invalid/' }),
  ).toThrow('Missing approved CSS image')
  expect(
    renderSlide(deck().slides[0] as ReturnType<typeof deck>['slides'][number], { images: missing }),
  ).not.toContain('url(')
  await expect(buildHtml(deck(), { title: 'Fictional', images: missing })).rejects.toThrow(
    'Missing approved CSS image',
  )
  expect(fetch).not.toHaveBeenCalled()
})
it('AST-003 EXP-004: failed CSS embedding aborts HTML, and PPTX explicitly rejects unsupported backgrounds', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => ({ ok: false })),
  )
  await expect(buildHtml(deck(), { title: 'Fictional', images })).rejects.toThrow(
    'could not be embedded',
  )
  await expect(measureSlides(deck(), { images })).rejects.toMatchObject({
    code: 'pptx-limit',
    page: 1,
    what: 'a CSS background image',
  })
  expect(source).toContain('url(assets/bg.svg)')
})
it('AST-003 EXP-004: CSS embedding passes cancellation to resource fetch and never returns partial bytes', async () => {
  const root = document.createElement('div')
  root.innerHTML = '<style data-koma-styles>div{background:url(blob:owned)}</style>'
  const original = root.innerHTML
  const controller = new AbortController()
  let start: (() => void) | undefined
  const started = new Promise<void>((resolve) => {
    start = resolve
  })
  vi.stubGlobal(
    'fetch',
    vi.fn(
      (_url, options: RequestInit) =>
        new Promise((_resolve, reject) => {
          options.signal?.addEventListener('abort', () => reject(Error('cancelled')), {
            once: true,
          })
          start?.()
        }),
    ),
  )
  const output = inlineCssImages(root, controller.signal)
  const rejected = expect(output).rejects.toThrow('cancelled')
  await started
  controller.abort()
  await rejected
  expect(root.innerHTML).toBe(original)
})
it('AST-003 EXP-001: PDF preparation waits for CSS image decoding and rejects decoding failure', async () => {
  const root = document.createElement('div')
  root.innerHTML = '<style data-koma-styles>div{background:url(blob:owned),url(blob:owned)}</style>'
  expect(cssImageUrls(root)).toEqual(['blob:owned'])
  let finish: (() => void) | undefined
  const decode = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve
      }),
  )
  vi.stubGlobal(
    'Image',
    class {
      src = ''
      decode = decode
    },
  )
  let ready = false
  const preparing = requireCssImages(root).then(() => {
    ready = true
  })
  await Promise.resolve()
  expect(ready).toBe(false)
  finish?.()
  await preparing
  expect(ready).toBe(true)
  expect(decode).toHaveBeenCalledOnce()
  decode.mockRejectedValueOnce(Error('broken image'))
  await expect(requireCssImages(root)).rejects.toThrow('could not be decoded')
})
