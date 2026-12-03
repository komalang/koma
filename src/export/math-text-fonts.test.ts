// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { buildDeck } from '../core/model/deck'
import { buildHtml } from './html'

const fonts = Object.getOwnPropertyDescriptor(document, 'fonts')
let sheet: HTMLStyleElement
let load = vi.fn()
beforeEach(() => {
  load = vi.fn().mockResolvedValue([{ status: 'loaded' }])
  Object.defineProperty(document, 'fonts', {
    configurable: true,
    value: { ready: Promise.resolve(), load },
  })
  sheet = document.createElement('style')
  sheet.textContent = '.slide {font-family:"Noto Sans CJK JP";font-weight:400}'
  document.head.append(sheet)
})
afterEach(() => {
  sheet.remove()
  document.querySelectorAll('[data-koma-text-fonts]').forEach((node) => {
    node.remove()
  })
  vi.restoreAllMocks()
  if (fonts) Object.defineProperty(document, 'fonts', fonts)
  else Reflect.deleteProperty(document, 'fonts')
})
it('THM-001 RND-003 EXP-004: final SVG-only formulas do not acquire/embed body fonts from pending TeX', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(Error('No body font needed'))
  const deck = buildDeck('[math: \\int_0^1 x]', undefined),
    before = structuredClone(deck)
  const html = await buildHtml(deck, { title: 'Formula' })
  expect(load).not.toHaveBeenCalled()
  expect(fetch).not.toHaveBeenCalled()
  expect(html).toContain('<path')
  expect(html).not.toContain('@font-face')
  expect(html).not.toContain('data-math-status="pending"')
  expect(deck).toEqual(before)
})
it('THM-001 RND-003: mixed body text still requests and embeds its actual font candidate', async () => {
  sheet.textContent = '.slide {font-family:"Noto Sans CJK JP";font-weight:700}'
  const fetch = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(
      new Response(new Uint8Array(readFileSync('public/fonts/cjk/sans-700.woff2'))),
    )
  const deck = buildDeck('[box: 日本語 $x$]\n[math: x^2]', undefined)
  const html = await buildHtml(deck, { title: 'Mixed' })
  expect(load).toHaveBeenCalledTimes(1)
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(html).toContain('data:font/woff2;base64,')
  expect(html.match(/data-math-status="ready"/g)).toHaveLength(2)
})
