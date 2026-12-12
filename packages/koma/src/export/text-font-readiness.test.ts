// @vitest-environment jsdom
import type { Blob as NodeBlob } from 'node:buffer'
import { readFileSync } from 'node:fs'
import JSZip from 'jszip'
import { createComponent } from 'solid-js'
import { render } from 'solid-js/web'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { loaded } from '../../../../tests/unit/time-limit'
import { buildDeck } from '../core/model/deck'
import { buildHtml } from './html'
import { measureSlides } from './measure'
import { PrintDeck } from './PrintDeck'
import { buildPptx } from './pptx/pptx'

const originalFonts = Object.getOwnPropertyDescriptor(document, 'fonts')
const originalAnimations = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'getAnimations')
let stop = () => {}
let load = vi.fn()
const fontResponse = async (url: RequestInfo | URL) => {
  const file = new URL(String(url), document.baseURI).pathname.split('/').at(-1)
  if (!file || !/^(?:sans|serif|mono)-(?:400|700)\.woff2$/.test(file))
    throw Error('Unexpected fixture URL')
  return new Response(new Uint8Array(readFileSync(`public/fonts/cjk/${file}`)), {
    headers: { 'Content-Type': 'font/woff2' },
  })
}
const source = '[box: 日本語 English λ ∑ **Bold** `iMW0[]`]\n"""\nPrivate notes\n"""\n'
const simple = buildDeck('[box: 日本語 English]', undefined)
const deck = buildDeck(source, undefined)
const turn = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve()
}
beforeEach(() => {
  load = vi.fn().mockResolvedValue([{ status: 'loaded' }])
  Object.defineProperty(document, 'fonts', {
    configurable: true,
    value: { load, ready: Promise.resolve() },
  })
  Object.defineProperty(HTMLElement.prototype, 'getAnimations', {
    configurable: true,
    value: () => [],
  })
  const sheet = document.createElement('style')
  sheet.dataset.textFontFixture = ''
  // Explicit selectors allow jsdom to exercise the real output host despite its lack of CSS variable inheritance.
  sheet.textContent =
    '.slide p {font-family:"Noto Sans CJK JP";font-weight:700} .slide code {font-family:"Noto Sans Mono CJK JP";font-weight:400}'
  document.head.append(sheet)
})
afterEach(() => {
  stop()
  stop = () => {}
  vi.restoreAllMocks()
  document.body.replaceChildren()
  document.querySelectorAll('[data-text-font-fixture],[data-koma-text-fonts]').forEach((node) => {
    node.remove()
  })
  if (originalFonts) Object.defineProperty(document, 'fonts', originalFonts)
  else Reflect.deleteProperty(document, 'fonts')
  if (originalAnimations)
    Object.defineProperty(HTMLElement.prototype, 'getAnimations', originalAnimations)
  else Reflect.deleteProperty(HTMLElement.prototype, 'getAnimations')
})

// Builds the whole export in jsdom: 3.1 s quiet; the limit is 4× that, times the load (`loaded`).
it('THM-001 EXP-004: real HTML host embeds only used local faces and license, preserving source and notes exclusion', {
  timeout: loaded(12200),
}, async () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(fontResponse)
  const before = structuredClone(deck)
  const html = await buildHtml(deck, { title: 'Fictional specimen' })
  expect(fetch.mock.calls.map(([url]) => String(url))).toEqual([
    expect.stringContaining('sans-700.woff2'),
    expect.stringContaining('mono-400.woff2'),
  ])
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const css = [...doc.querySelectorAll('style')].map((node) => node.textContent).join('\n')
  expect(css.match(/@font-face/g)).toHaveLength(2)
  expect(css).not.toContain('.woff2')
  expect(css).toContain('base64,')
  expect(doc.getElementById('koma-text-font-license')?.textContent).toContain(
    'SIL OPEN FONT LICENSE',
  )
  expect(doc.body.textContent).toContain('日本語 English')
  expect(doc.body.textContent).not.toContain('Private notes')
  expect(deck).toEqual(before)
  expect(source).toContain('**Bold**')
})

it('THM-001 EXP-004: even an already-ready face cannot conceal missing embedding bytes', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status: 404 }))
  await expect(buildHtml(deck, { title: 'Fictional' })).rejects.toThrow('local text font')
})

it('THM-001 EXP-004: HTML snapshots font choice before a delayed load and later theme change', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(fontResponse)
  // Use a distinct face not already in this document's bounded registry.
  const sheet = document.querySelector('[data-text-font-fixture]') as HTMLStyleElement
  sheet.textContent = '.slide p {font-family:"Noto Sans Mono CJK JP";font-weight:700}'
  let resolve!: (faces: FontFace[]) => void
  load.mockImplementation(
    () =>
      new Promise<FontFace[]>((yes) => {
        resolve = yes
      }),
  )
  const pending = buildHtml(simple, { title: 'Captured' })
  await turn()
  expect(load).toHaveBeenCalledWith('700 16px "Noto Sans Mono CJK JP"', '日本語Ag')
  sheet.textContent = '.slide p {font-family:Georgia}'
  resolve([{ status: 'loaded' } as FontFace])
  const html = await pending
  expect(html).toContain('font-family: "Noto Sans Mono CJK JP"')
  expect(html).not.toContain('font-family: Georgia')
})

it('THM-001 EXP-001: actual print host waits and releases on font failure without printing', async () => {
  const sheet = document.querySelector('[data-text-font-fixture]') as HTMLStyleElement
  sheet.textContent = '.slide p {font-family:"Noto Serif CJK JP";font-weight:700}'
  let rejectFirst!: (reason: Error) => void
  let calls = 0
  load.mockImplementation(() => {
    calls += 1
    if (calls === 1)
      return new Promise((_yes, no) => {
        rejectFirst = no
      })
    return Promise.reject(Error('missing local asset'))
  })
  const print = vi.spyOn(window, 'print').mockImplementation(() => {})
  const error = vi.fn(),
    done = vi.fn()
  const root = document.createElement('div')
  document.body.append(root)
  stop = render(
    () => createComponent(PrintDeck, { deck: simple, onError: error, onDone: done }),
    root,
  )
  await turn()
  expect(print).not.toHaveBeenCalled()
  expect(document.querySelector('.print-deck')).not.toBeNull()
  rejectFirst(Error('missing local asset'))
  await turn()
  await new Promise((resolve) => setTimeout(resolve, 50))
  await turn()
  expect(load).toHaveBeenCalledTimes(2)
  await turn()
  expect(print).not.toHaveBeenCalled()
  expect(error).toHaveBeenCalledTimes(1)
  expect(done).toHaveBeenCalledTimes(1)
  expect(document.querySelector('.print-deck')).toBeNull()
})

it('THM-001 EXP-002: PPTX measurement refuses a failed required face before returning geometry', async () => {
  const sheet = document.querySelector('[data-text-font-fixture]') as HTMLStyleElement
  sheet.textContent = '.slide p {font-family:"Noto Sans Mono CJK JP";font-weight:700}'
  load.mockResolvedValue([])
  await expect(measureSlides(simple, {})).rejects.toThrow('local text font')
  expect(document.body.querySelector('[aria-hidden="true"]')).toBeNull()
})

it('THM-001 EXP-002: editable PPTX names the body/code families without pretending to embed browser fonts', async () => {
  const measured = [
    {
      notes: 'Fictional note',
      images: [],
      frames: [
        {
          x: 0,
          y: 0,
          w: 600,
          h: 300,
          r: 0,
          pictures: [],
          paragraphs: [
            {
              fontSize: 24,
              spaceBefore: 0,
              level: 0,
              face: 'Noto Sans CJK JP',
              runs: [{ text: '日本語 English λ ∑' }, { text: 'iMW0[]', code: true }],
            },
          ],
        },
      ],
    },
  ]
  const before = structuredClone(measured)
  const blob = await buildPptx(measured, { width: 1920, height: 1080 }, 'Fictional')
  const zip = await JSZip.loadAsync(await (blob as NodeBlob).arrayBuffer())
  const xml = await zip.file('ppt/slides/slide1.xml')?.async('string')
  expect(xml).toContain('Noto Sans CJK JP')
  expect(xml).toContain('Noto Sans Mono CJK JP')
  expect(xml).toContain('日本語 English λ ∑')
  expect(Object.keys(zip.files).some((name) => /\.(?:woff2|otf|ttf)$/.test(name))).toBe(false)
  expect(measured).toEqual(before)
})

it('THM-001 EXP-004 AST-005: delayed vector resources retain the existing image-readiness barrier', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(fontResponse)
  const images = Object.assign(new Map<string, string>(), {
    vectors: new Map<string, string>(),
    ready: Promise.resolve(),
  })
  let ready!: () => void
  images.ready = new Promise<void>((resolve) => {
    ready = resolve
  })
  const withImage = buildDeck('[figure src=assets/figure.pdf: Caption]', undefined)
  const pending = buildHtml(withImage, { title: 'Figure', images })
  images.set('assets/figure.pdf', 'data:application/pdf;base64,JVBERg==')
  images.vectors.set(
    'assets/figure.pdf#page=1',
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0L10 10"/></svg>',
  )
  ready()
  const html = await pending
  expect(html).toContain('M0 0L10 10')
  expect(html).toContain('Caption')
  expect(html).not.toContain('data-pdf-error')
})
