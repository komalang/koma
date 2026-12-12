// @vitest-environment jsdom

import { JSDOM } from 'jsdom'
import { afterEach, expect, it, vi } from 'vitest'
import {
  installTextFonts,
  prepareTextFonts,
  requireTextFonts,
  TEXT_FONT_FAILURE,
  TextFontError,
  textFontsIn,
  unavailableWeightDetail,
  unavailableWeightsIn,
} from './text-fonts'

function fixture() {
  const doc = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
    url: 'https://example.com/app/',
  }).window.document
  const host = doc.createElement('div')
  host.innerHTML =
    '<p style="font-family:&quot;Noto Sans CJK JP&quot;;font-weight:400">日本語 English λ ∑</p><code style="font-family:&quot;Noto Sans Mono CJK JP&quot;;font-weight:700">iMW0[]</code><p style="font-family:Georgia,serif">Override</p><svg><text style="font-family:&quot;Noto Serif CJK JP&quot;">Math is separate</text></svg>'
  doc.body.append(host)
  let resolve!: (faces: FontFace[]) => void
  const pending = new Promise<FontFace[]>((yes) => {
    resolve = yes
  })
  const load = vi.fn(() => pending)
  Object.defineProperty(doc, 'fonts', { value: { load, ready: Promise.resolve() } })
  return { doc, host, load, resolve: () => resolve([{ status: 'loaded' } as FontFace]) }
}
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

it('THM-001: fixed local families preserve overrides, source bytes and separate math roles', () => {
  const { doc, host } = fixture()
  const source = host.innerHTML
  installTextFonts(doc)
  installTextFonts(doc)
  expect(doc.querySelectorAll('style[data-koma-text-fonts]')).toHaveLength(1)
  const rules = doc.head.textContent ?? ''
  expect(rules.match(/@font-face/g)).toHaveLength(7)
  // THM-015: one rule per face, so a browser loads only the faces its text uses; Medium answers 600.
  expect(rules).toContain(
    'font-weight:500 600;font-display:swap;src:url("https://example.com/fonts/cjk/sans-500.woff2")',
  )
  expect(rules).toContain(
    'font-weight:400;font-display:swap;src:url("https://example.com/fonts/cjk/serif-400.woff2")',
  )
  expect(rules).not.toContain('serif-500')
  expect(rules).toContain('https://example.com/fonts/cjk/serif-700.woff2')
  expect(rules).not.toContain('local(')
  expect(rules).not.toContain('google')
  expect(textFontsIn(host)).toEqual(new Set(['sans-400', 'mono-700']))
  expect(host.innerHTML).toBe(source)
})

it('THM-001: native local resource root needs no remote connect permission', () => {
  const { doc } = fixture()
  const meta = doc.createElement('meta')
  meta.name = 'koma-text-font-root'
  meta.content = 'https://native.example.com/runtime/fonts/cjk'
  doc.head.append(meta)
  installTextFonts(doc)
  expect(doc.head.textContent).toContain(
    'https://native.example.com/runtime/fonts/cjk/sans-400.woff2',
  )
  expect(doc.head.textContent).not.toContain('https://example.com/fonts/')
})

it('THM-001 THM-015 EXP-001: concurrent views share at most seven face loads; readiness waits for actual faces', async () => {
  const { host, load, resolve } = fixture()
  let done = false
  const a = requireTextFonts(host).then(() => {
    done = true
  })
  const b = requireTextFonts(host)
  await Promise.resolve()
  expect(done).toBe(false)
  expect(load).toHaveBeenCalledTimes(2)
  // Each face loads the characters the text uses (only their slices where the faces are cut).
  const sample = [...new Set(`A${host.textContent?.replace(/\s+/g, '')}`)].sort().join('')
  expect(load).toHaveBeenCalledWith('700 16px "Noto Sans Mono CJK JP"', sample)
  resolve()
  await Promise.all([a, b])
  await requireTextFonts(host)
  expect(load).toHaveBeenCalledTimes(2)
})

it.each(['source/Undo ABA', 'theme switch', 'document switch', 'dispose'])(
  'THM-001 RND-014: delayed font does not apply stale view state after %s',
  async () => {
    const { host, resolve } = fixture()
    let generation = 1
    const waiting = prepareTextFonts(host, () => generation === 1)
    generation++
    host.dataset.textFontState = 'new-view'
    resolve()
    expect(await waiting).toBe(false)
    expect(host.dataset.textFontState).toBe('new-view')
  },
)

it('THM-001 EXP-001: fonts.ready success cannot conceal a missing face; screen fallback and strict output differ', async () => {
  const { doc, host, load } = fixture()
  load.mockResolvedValue([])
  const notify = vi.fn()
  // The event constructor belongs to this document's realm.
  vi.stubGlobal('CustomEvent', doc.defaultView?.CustomEvent)
  host.addEventListener(TEXT_FONT_FAILURE, notify)
  const source = host.innerHTML
  expect(await prepareTextFonts(host, () => true)).toBe(false)
  expect(host.dataset.textFontState).toBe('fallback')
  expect(notify).toHaveBeenCalledTimes(1)
  expect(await prepareTextFonts(host, () => true)).toBe(false)
  expect(notify).toHaveBeenCalledTimes(1)
  await expect(requireTextFonts(host)).rejects.toBeInstanceOf(TextFontError)
  expect(host.innerHTML).toBe(source)
  vi.unstubAllGlobals()
})

it('THM-015: a transient first face failure succeeds on retry without a failure event', async () => {
  const { host, load } = fixture()
  host.innerHTML = '<p style="font-family:&quot;Noto Sans CJK JP&quot;">Startup</p>'
  load
    .mockRejectedValueOnce(new Error('startup race'))
    .mockResolvedValueOnce([{ status: 'loaded' } as FontFace])
  const notify = vi.fn()
  host.addEventListener(TEXT_FONT_FAILURE, notify)
  expect(await prepareTextFonts(host, () => true)).toBe(true)
  expect(load).toHaveBeenCalledTimes(2)
  expect(notify).not.toHaveBeenCalled()
})

it('THM-001: serif is explicit, not inferred from body or math; quoted families and weight matching work', () => {
  const { host } = fixture()
  host.innerHTML =
    '<p style="font-family: &quot;Noto Serif CJK JP&quot;,serif;font-weight:500">A</p><p style="font-family: &quot;Noto Serif CJK JP&quot;;font-weight:800">B</p>'
  expect(textFontsIn(host)).toEqual(new Set(['serif-400', 'serif-700']))
})

it('THM-001 EXP-004: cancellation releases one snapshot without poisoning another view of the fixed face', async () => {
  const { doc, host, resolve, load } = fixture()
  const { requireTextFontIds } = await import('./text-fonts')
  const control = new AbortController()
  const cancelled = requireTextFontIds(
    doc,
    new Set(['sans-400']),
    control.signal,
    host.textContent ?? '',
  )
  const other = requireTextFonts(host)
  control.abort()
  await expect(cancelled).rejects.toThrow('cancelled')
  resolve()
  await other
  expect(load).toHaveBeenCalledTimes(2)
})

it.each(['/app/', './'])(
  'THM-001: local font URLs follow the configured application base %s',
  (base) => {
    vi.stubEnv('BASE_URL', base)
    const { doc } = fixture()
    installTextFonts(doc)
    expect(doc.head.textContent).toContain('https://example.com/app/fonts/cjk/sans-400.woff2')
  },
)

it('THM-001: a quoted comma in a custom family is not a stock face; CSS escapes retain identity', () => {
  const { host } = fixture()
  host.innerHTML =
    '<p style=\'font-family:"Noto Sans CJK JP, Fictional",serif\'>Custom</p><p style=\'font-family:"Noto\\20 Sans CJK JP",serif\'>日本語</p>'
  expect(textFontsIn(host)).toEqual(new Set(['sans-400']))
  host.lastElementChild?.remove()
  expect(textFontsIn(host)).toEqual(new Set())
})

it('THM-001: CSS parser preserves unquoted escapes and case-insensitive fallback identity independently of DOM serialization', async () => {
  const { cssFontFamilies } = await import('./text-fonts')
  // jsdom strips the unquoted backslash before getComputedStyle; do not alias its broken value.
  expect(cssFontFamilies('Noto\\20 Sans CJK JP, "NOTO SANS CJK JP", serif')).toEqual([
    'noto sans cjk jp',
    'noto sans cjk jp',
    'serif',
  ])
  expect(cssFontFamilies('"Noto Sans CJK JP, Fictional", serif')).toEqual([
    'noto sans cjk jp, fictional',
    'serif',
  ])
})

it('SRC-004: a font stack is parsed once, and the kept spelling is a separate answer', async () => {
  const { cssFontFamilies } = await import('./text-fonts')
  const stack = '"Fictional Sans", Georgia, serif'
  const first = cssFontFamilies(stack)
  expect(cssFontFamilies(stack)).toBe(first)
  expect(Object.isFrozen(first)).toBe(true)
  expect(first).toEqual(['fictional sans', 'georgia', 'serif'])
  expect(cssFontFamilies(stack, true)).toEqual(['Fictional Sans', 'Georgia', 'serif'])
})

it('SRC-004: only elements with text of their own are styled, and math, pictures and code are not entered', async () => {
  const { textElements } = await import('./text-fonts')
  const { doc, host } = fixture()
  host.innerHTML =
    '<div><p>One <b>two</b></p><span> </span><span data-math-tex="x"><i>x</i><b>y</b></span><svg><text>t</text></svg><script>1</script><ul><li>Item</li></ul></div>'
  const view = doc.defaultView
  if (!view) throw new Error('Missing window')
  const styled = vi.spyOn(view, 'getComputedStyle')
  const matched = vi.spyOn(view.Element.prototype, 'matches')
  expect([...textElements(host)].map((element) => element.tagName)).toEqual(['P', 'B', 'LI'])
  // Each element is asked once whether to enter it; the math's, picture's and script's insides never.
  expect(matched).toHaveBeenCalledTimes(9)
  textFontsIn(host)
  expect(styled).toHaveBeenCalledTimes(3)
})

it.each([
  ['1', 400],
  ['399.9', 400],
  ['400', 400],
  ['450', 500],
  ['499.9', 500],
  ['500', 500],
  ['500.1', 500],
  ['550', 500],
  ['599.9', 500],
  ['600', 500],
  ['600.1', 700],
  ['650', 700],
  ['700', 700],
  ['1000', 700],
  ['normal', 400],
  ['bold', 700],
])(
  'THM-001 THM-015: CSS weight %s matches the bundled sans %i face without rewriting the request',
  (weight, face) => {
    const host = document.createElement('div')
    host.innerHTML = `<p style='font-family:"Noto Sans CJK JP";font-weight:${weight}'>日本語</p>`
    document.body.append(host)
    const before = host.innerHTML
    expect([...textFontsIn(host)]).toEqual([`sans-${face}`])
    expect(host.innerHTML).toBe(before)
    host.remove()
  },
)

it('THM-015: a weight a bundled family has no face for is said once, with the face it is drawn in', () => {
  const host = document.createElement('div')
  const sans = '&quot;Noto Sans CJK JP&quot;, sans-serif'
  const serif = '&quot;Noto Serif CJK JP&quot;, serif'
  host.innerHTML = [
    `<p style="font-family:${sans};font-weight:500">Medium is a face</p>`,
    `<p style="font-family:${sans};font-weight:600">Former semibold</p>`,
    `<p style="font-family:${sans};font-weight:600">Said once</p>`,
    `<p style="font-family:${serif};font-weight:600">Serif has no 600</p>`,
    `<p style="font-family:${serif};font-weight:500">Nor 500</p>`,
    `<p style="font-family:Georgia, ${serif};font-weight:600">Another font's weights are its own</p>`,
    `<p style="font-family:${sans};font-weight:700">Bold <strong style="font-family:${sans};font-weight:900">bolder</strong></p>`,
  ].join('')
  document.body.append(host)
  const found = unavailableWeightsIn(host)
  expect(found).toEqual([
    { family: 'Noto Sans CJK JP', requested: 600, drawn: 500 },
    { family: 'Noto Serif CJK JP', requested: 600, drawn: 700 },
    { family: 'Noto Serif CJK JP', requested: 500, drawn: 400 },
  ])
  expect(found.map(unavailableWeightDetail)).toEqual([
    '"Noto Sans CJK JP" has no 600; drawn at 500',
    '"Noto Serif CJK JP" has no 600; drawn at 700',
    '"Noto Serif CJK JP" has no 500; drawn at 400',
  ])
  expect(textFontsIn(host)).toEqual(new Set(['sans-500', 'sans-700', 'serif-400', 'serif-700']))
  host.remove()
})

it('THM-015: a deck without Medium text asks for no Medium face', () => {
  const host = document.createElement('div')
  host.innerHTML =
    '<p style=\'font-family:"Noto Sans CJK JP";font-weight:400\'>A</p><b style=\'font-family:"Noto Sans CJK JP";font-weight:700\'>B</b>'
  document.body.append(host)
  expect(textFontsIn(host)).toEqual(new Set(['sans-400', 'sans-700']))
  host.remove()
})

/** A document whose font set answers each load in turn, and says whether fonts are loading. */
function answering(...answers: (() => Promise<FontFace[]>)[]) {
  const doc = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
    url: 'https://example.com/app/',
  }).window.document
  const fonts = {
    status: 'loaded' as 'loaded' | 'loading',
    load: vi.fn(),
    ready: Promise.resolve(),
  }
  for (const answer of answers) fonts.load.mockImplementationOnce(answer)
  Object.defineProperty(doc, 'fonts', { value: fonts })
  return { doc, fonts }
}
const face = (status: FontFaceLoadStatus) => ({ status }) as FontFace

it('THM-015 PRS-002: a face still loading after 15 s is slow, not missing, and arrives', async () => {
  vi.useFakeTimers()
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  let arrive!: (faces: FontFace[]) => void
  const { doc, fonts } = answering(() => new Promise((yes) => (arrive = yes)))
  fonts.status = 'loading'
  const { requireTextFontIds } = await import('./text-fonts')
  let done = false
  const ready = requireTextFontIds(doc, new Set(['sans-500']), undefined, '準備 Results').then(
    () => (done = true),
  )
  await vi.advanceTimersByTimeAsync(40_000)
  expect(done).toBe(false)
  arrive([face('loaded')])
  await ready
  expect(done).toBe(true)
  expect(warn).not.toHaveBeenCalled()
  vi.useRealTimers()
})

it('THM-015: a face that never arrives fails for a timeout, at the latest after 60 s', async () => {
  vi.useFakeTimers()
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const { doc, fonts } = answering(() => new Promise(() => {}))
  fonts.status = 'loading'
  const { requireTextFontIds } = await import('./text-fonts')
  const ready = requireTextFontIds(doc, new Set(['sans-400']), undefined, 'Opening')
  const failed = expect(ready).rejects.toMatchObject({ font: 'sans-400', reason: 'timeout' })
  await vi.advanceTimersByTimeAsync(60_000)
  await failed
  expect(warn).toHaveBeenCalledWith(expect.stringContaining('sans-400 fell back: timeout'))
  vi.useRealTimers()
})

it('THM-015: each fallback names its face and reason, and a failure is asked again next time', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const { doc } = answering(
    () => Promise.resolve([]),
    () => Promise.resolve([]),
    () => Promise.resolve([face('loaded'), face('error')]),
    () => Promise.resolve([face('loaded'), face('error')]),
    () => Promise.reject(new Error('refused')),
    () => Promise.reject(new Error('refused')),
    () => Promise.resolve([face('loaded')]),
  )
  const { requireTextFontIds } = await import('./text-fonts')
  const ask = () => requireTextFontIds(doc, new Set(['mono-700']), undefined, 'iMW0')
  await expect(ask()).rejects.toMatchObject({ font: 'mono-700', reason: 'faces=0' })
  await expect(ask()).rejects.toMatchObject({ reason: 'unloaded:error' })
  await expect(ask()).rejects.toMatchObject({ reason: 'rejected' })
  // Not kept: the fourth request loads the face.
  await expect(ask()).resolves.toBeUndefined()
})

it('THM-015 PRS-002: a page that falls back records which face and why', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const { doc } = answering(
    () => Promise.resolve([face('error')]),
    () => Promise.resolve([face('error')]),
  )
  vi.stubGlobal('CustomEvent', doc.defaultView?.CustomEvent)
  const host = doc.createElement('div')
  host.innerHTML = '<p style="font-family:&quot;Noto Sans CJK JP&quot;;font-weight:400">準備</p>'
  doc.body.append(host)
  expect(await prepareTextFonts(host, () => true)).toBe(false)
  expect(host.dataset.textFontState).toBe('fallback')
  expect(host.dataset.textFontFailure).toBe('sans-400: unloaded:error')
})
