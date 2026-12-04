// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { buildDeck } from '../core/model/deck'
import { buildHtml } from './html'

const fonts = Object.getOwnPropertyDescriptor(document, 'fonts')
const source = '[box: 日本語 English]'
const deck = buildDeck(source, undefined)
let sheet: HTMLStyleElement
beforeEach(() => {
  Object.defineProperty(document, 'fonts', {
    configurable: true,
    value: { load: vi.fn().mockResolvedValue([{ status: 'loaded' }]), ready: Promise.resolve() },
  })
  sheet = document.createElement('style')
  sheet.textContent = '.slide p {font-family:"Noto Sans CJK JP";font-weight:400}'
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
it('THM-001 EXP-004: HTTP 200 HTML is rejected as a font, rather than embedded as standalone success', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response('<!doctype html><title>Not a font</title>', {
      headers: { 'Content-Type': 'font/woff2' },
    }),
  )
  await expect(buildHtml(deck, { title: 'Fictional' })).rejects.toThrow()
})
it('THM-001 EXP-004: lower-case quoted CSS family receives the same required font embedding', async () => {
  sheet.textContent = '.slide p {font-family:"noto sans cjk jp",sans-serif;font-weight:400}'
  vi.spyOn(globalThis, 'fetch').mockImplementation(
    async () => new Response(new Uint8Array(readFileSync('public/fonts/cjk/sans-400.woff2'))),
  )
  const html = await buildHtml(deck, { title: 'Fictional' })
  expect(html).toContain('@font-face')
  expect(html).toContain('base64,')
})

it.each([
  '"NOTO SANS CJK JP", serif',
  '"Missing Fictional", "noto sans cjk jp", sans-serif',
  '"Noto\\20 Sans CJK JP", serif',
])(
  'THM-001 EXP-004: quoted/case/escaped/fallback family %s shares the stock decision',
  async (family) => {
    sheet.textContent = `.slide p {font-family:${family};font-weight:400}`
    const fetch = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(
        async () => new Response(new Uint8Array(readFileSync('public/fonts/cjk/sans-400.woff2'))),
      )
    const html = await buildHtml(deck, { title: 'Fictional' })
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(html).toContain('data:font/woff2;base64,')
  },
)
it.each([
  '"Noto Sans CJK JP, Fictional", serif',
  '"Noto Sans JP", sans-serif',
  '"Noto Sans CJK JP Extra", serif',
])('THM-001: distinct family %s is not admitted as the bundled family', async (family) => {
  sheet.textContent = `.slide p {font-family:${family};font-weight:400}`
  const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(Error('No stock font needed'))
  const html = await buildHtml(deck, { title: 'Fictional' })
  expect(fetch).not.toHaveBeenCalled()
  expect(html).not.toContain('@font-face')
})
it.each(['truncated', 'signature', 'tampered', 'stream failure'])(
  'THM-001 EXP-004: %s stock response is rejected even when FontFaceSet already reports ready',
  async (kind) => {
    const original = new Uint8Array(readFileSync('public/fonts/cjk/sans-400.woff2')),
      bytes = new Uint8Array(original)
    if (kind === 'signature') bytes[0] = 0
    if (kind === 'tampered') bytes[bytes.length - 1] = (bytes[bytes.length - 1] ?? 0) ^ 1
    const response =
      kind === 'stream failure'
        ? new Response(
            new ReadableStream({
              start(control) {
                control.enqueue(bytes.subarray(0, 128))
                control.error(Error('cut'))
              },
            }),
          )
        : new Response(kind === 'truncated' ? bytes.subarray(0, -1) : bytes)
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(response)
    await expect(buildHtml(deck, { title: 'Fictional' })).rejects.toThrow('local text font')
    expect(bytes.length).toBe(original.length)
    expect(readFileSync('public/fonts/cjk/sans-400.woff2').equals(Buffer.from(original))).toBe(true)
  },
)
it('THM-001 EXP-004: real known WOFF2 bytes embed with a generic or incorrect MIME header', async () => {
  const bytes = new Uint8Array(readFileSync('public/fonts/cjk/sans-400.woff2'))
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(bytes, {
      headers: { 'Content-Type': 'text/html', 'Content-Length': String(bytes.length) },
    }),
  )
  const html = await buildHtml(deck, { title: 'Fictional' })
  const encoded = /data:font\/woff2;base64,([A-Za-z0-9+/=]+)/.exec(html)?.[1]
  if (!encoded) throw Error('No font in HTML')
  expect(Buffer.from(encoded, 'base64').equals(Buffer.from(bytes))).toBe(true)
})

it('THM-001 EXP-004: a wrong advertised size cancels the unused response before embedding', async () => {
  const cancel = vi.fn(),
    stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array([1]))
      },
      cancel,
    })
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(
    new Response(stream, { headers: { 'Content-Length': '999999999' } }),
  )
  await expect(buildHtml(deck, { title: 'Fictional' })).rejects.toThrow('unexpected font size')
  expect(cancel).toHaveBeenCalledTimes(1)
})

it.each([
  [400, 400],
  [450, 500],
  [500, 500],
  [550, 500],
  [600, 500],
  [600.1, 700],
  [650, 700],
])(
  'THM-001 THM-015 EXP-004: standalone CSS weight %s waits for and embeds only the matched %s face',
  async (weight, face) => {
    vi.resetModules()
    const { buildHtml: snapshotHtml } = await import('./html')
    const before = structuredClone(deck)
    sheet.textContent = `.slide p {font-family:"Noto Sans CJK JP";font-weight:${weight}}`
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      expect(String(url)).toContain(`sans-${face}.woff2`)
      return new Response(new Uint8Array(readFileSync(`public/fonts/cjk/sans-${face}.woff2`)))
    })
    const html = await snapshotHtml(deck, { title: 'Fictional' })
    expect(document.fonts.load).toHaveBeenCalledWith(`${face} 16px "Noto Sans CJK JP"`, '日本語Ag')
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(new RegExp(`font-weight:\\s*${weight}`).test(html)).toBe(true)
    // Only the matched face is embedded; Medium answers 500 to 600 (THM-015).
    const descriptor = face === 500 ? '500 600' : String(face)
    expect(new RegExp(`font-weight:\\s*${descriptor};`).test(html)).toBe(true)
    expect((html.match(/data:font\/woff2/g) ?? []).length).toBe(1)
    expect(deck).toEqual(before)
  },
)

it.each([false, true])(
  'THM-001 EXP-004: AbortSignal releases stalled font bytes even with pending underlying cancel=%s',
  async (pendingCancel) => {
    let stream!: ReadableStreamDefaultController<Uint8Array>
    const cancel = vi.fn(() => (pendingCancel ? new Promise<void>(() => {}) : undefined))
    const response = new Response(
      new ReadableStream<Uint8Array>({
        start(control) {
          stream = control
          control.enqueue(new Uint8Array([0x77]))
        },
        cancel,
      }),
    )
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(response)
    const controller = new AbortController()
    const result = buildHtml(deck, { title: 'Fictional', signal: controller.signal }).then(
      () => 'completed',
      (error) => (error === controller.signal.reason ? 'cancelled' : 'failed'),
    )
    await vi.waitFor(() => expect(response.body?.locked).toBe(true))
    controller.abort()
    const state = await Promise.race([
      result,
      new Promise((resolve) => setTimeout(() => resolve('pending'), 50)),
    ])
    // Release the original implementation during RED runs without leaving a pending task.
    if (!cancel.mock.calls.length) stream.error(Error('End stalled fixture'))
    await result
    expect(state).toBe('cancelled')
    expect(fetch.mock.calls[0]?.[1]?.signal).toBe(controller.signal)
    expect(cancel).toHaveBeenCalledTimes(1)
    expect(response.body?.locked).toBe(false)
  },
)

it('THM-001 EXP-004: cancelling font fetch before its response releases output', async () => {
  let rejectFetch!: (reason: unknown) => void
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(
    (_url, init) =>
      new Promise((_resolve, reject) => {
        rejectFetch = reject
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true })
      }),
  )
  const controller = new AbortController()
  const result = buildHtml(deck, { title: 'Fictional', signal: controller.signal }).then(
    () => 'completed',
    (error) => (error === controller.signal.reason ? 'cancelled' : 'failed'),
  )
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1))
  controller.abort()
  const state = await Promise.race([
    result,
    new Promise((resolve) => setTimeout(() => resolve('pending'), 50)),
  ])
  rejectFetch(Error('End pending fixture'))
  await result
  expect(state).toBe('cancelled')
  expect(fetch.mock.calls[0]?.[1]?.signal).toBe(controller.signal)
})

it('THM-001 EXP-004: a cancelled stream cannot cancel another output sharing face readiness', async () => {
  let stream!: ReadableStreamDefaultController<Uint8Array>
  const cancel = vi.fn()
  const response = new Response(
    new ReadableStream<Uint8Array>({
      start(control) {
        stream = control
        control.enqueue(new Uint8Array([0x77]))
      },
      cancel,
    }),
  )
  const bytes = new Uint8Array(readFileSync('public/fonts/cjk/sans-400.woff2'))
  const fetch = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(response)
    .mockImplementation(async () => new Response(bytes))
  const first = new AbortController(),
    second = new AbortController(),
    before = structuredClone(deck)
  const cancelled = buildHtml(deck, { title: 'Cancelled', signal: first.signal }).then(
    () => 'completed',
    (error) => (error === first.signal.reason ? 'cancelled' : 'failed'),
  )
  const kept = buildHtml(deck, { title: 'Kept', signal: second.signal })
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
  first.abort()
  const state = await Promise.race([
    cancelled,
    new Promise((resolve) => setTimeout(() => resolve('pending'), 50)),
  ])
  if (!cancel.mock.calls.length) stream.error(Error('End stalled fixture'))
  await cancelled
  const html = await kept
  expect(state).toBe('cancelled')
  expect(second.signal.aborted).toBe(false)
  expect(html.includes('data:font/woff2;base64,')).toBe(true)
  expect(cancel).toHaveBeenCalledTimes(1)
  expect(deck).toEqual(before)
})
