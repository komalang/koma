// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const budoux = vi.hoisted(() => ({ loads: 0 }))
vi.mock('budoux', async (original) => {
  budoux.loads++
  return original()
})

type Fallback = typeof import('./auto-phrase-fallback')

/** A fresh copy of the module, with nothing loaded, and the browser's answer to `auto-phrase`. */
async function fallback(supported: boolean): Promise<Fallback> {
  vi.stubGlobal('CSS', {
    supports: (_: string, value: string) => value !== 'auto-phrase' || supported,
  })
  vi.resetModules()
  return import('./auto-phrase-fallback')
}

/** A Japanese page holding `html`. */
function page(html: string, lang = 'ja') {
  const section = document.createElement('section')
  section.className = 'slide'
  section.lang = lang
  section.innerHTML = html
  document.body.append(section)
  return section
}

/** Runs the fallback on `root` and waits for BudouX and the refit it asks for. */
async function draw(module: Fallback, root: ParentNode) {
  const refit = vi.fn((roots: readonly ParentNode[]) => module.drawPhraseBreaks(roots, refit))
  module.drawPhraseBreaks([root], refit)
  await vi.waitFor(() => expect(refit).toHaveBeenCalled())
  return refit
}

const SENTENCE = 'マイクロ波パルスで量子ビットを制御します'

beforeEach(() => {
  budoux.loads = 0
})

afterEach(() => {
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})

it('THM-001: draws phrase breaks with <wbr> where auto-phrase is missing, then fits again', async () => {
  const module = await fallback(false)
  const section = page(`<div class="slot"><p>${SENTENCE}</p></div>`)
  const refit = await draw(module, section)
  const p = section.querySelector('p') as HTMLElement
  expect(refit).toHaveBeenCalledWith([section])
  expect(p.querySelectorAll('wbr').length).toBeGreaterThan(0)
  expect(p.hasAttribute(module.FALLBACK_MARK)).toBe(true)
  // No word is split: マイクロ波パルス stays in one piece.
  const pieces = [...p.childNodes]
    .filter((node) => node.nodeType === 3)
    .map((node) => node.textContent)
  expect(pieces.some((piece) => piece?.includes('マイクロ波パルス'))).toBe(true)
  // The text itself, and so what is copied, is unchanged.
  expect(p.textContent).toBe(SENTENCE)
  const range = document.createRange()
  range.selectNodeContents(p)
  expect(range.toString()).toBe(SENTENCE)
})

it('THM-001: leaves math, code, preformatted text, drawings and editors unbroken', async () => {
  const module = await fallback(false)
  const section = page(
    `<div class="slot"><p>${SENTENCE}</p>
    <p><span class="katex">${SENTENCE}</span><span data-math-tex='"x"'>${SENTENCE}</span></p>
    <p><code>${SENTENCE}</code></p><pre>${SENTENCE}</pre>
    <svg><text>${SENTENCE}</text></svg>
    <div data-in-slot-editor><div class="cm-editor"><p>${SENTENCE}</p></div></div></div>`,
  )
  await draw(module, section)
  expect(section.querySelectorAll('wbr').length).toBeGreaterThan(0)
  for (const selector of [
    '.katex',
    '[data-math-tex]',
    'code',
    'pre',
    'svg',
    '[data-in-slot-editor]',
  ])
    expect(section.querySelector(selector)?.querySelector('wbr'), selector).toBeNull()
})

it('THM-001: never breaks inside a URL, nor before closing or after opening marks', async () => {
  const { breaksIn } = await fallback(false)
  const text = '詳細はhttps://example.com/量子を参照、「量子ビット」です。'
  // Every position a boundary may be offered at, so only the guards decide.
  const everywhere = (value: string) => [...value]
  const offsets = breaksIn(text, everywhere)
  const url = text.indexOf('https://')
  const end = text.indexOf('を参照')
  expect(offsets.filter((at) => at > url && at < end)).toEqual([])
  for (const at of offsets) {
    expect(text[at]).not.toMatch(/[、。」]/u)
    expect(text[at - 1]).not.toBe('「')
  }
})

it('THM-001: loads nothing and changes nothing where the browser breaks phrases itself', async () => {
  const module = await fallback(true)
  const section = page(`<div class="slot"><p>${SENTENCE}</p></div>`)
  const before = section.innerHTML
  const refit = vi.fn()
  module.drawPhraseBreaks([section], refit)
  await new Promise((resolve) => setTimeout(resolve, 20))
  expect(budoux.loads).toBe(0)
  expect(refit).not.toHaveBeenCalled()
  expect(section.innerHTML).toBe(before)
})

it('THM-001: loads nothing for a page that is not Japanese', async () => {
  const module = await fallback(false)
  const section = page(`<div class="slot"><p>${SENTENCE}</p></div>`, 'en')
  const before = section.innerHTML
  module.drawPhraseBreaks([section], vi.fn())
  await new Promise((resolve) => setTimeout(resolve, 20))
  expect(budoux.loads).toBe(0)
  expect(section.innerHTML).toBe(before)
})

it('THM-001: breaks a page once, however often it is fitted or copied', async () => {
  const module = await fallback(false)
  const section = page(`<div class="slot"><p>${SENTENCE}</p></div>`)
  await draw(module, section)
  const once = section.innerHTML
  module.drawPhraseBreaks([section], vi.fn())
  module.drawPhraseBreaks([section], vi.fn())
  expect(section.innerHTML).toBe(once)
  // A copy of the drawn page, as an export measures, is not broken again.
  const copy = section.cloneNode(true) as HTMLElement
  document.body.append(copy)
  module.drawPhraseBreaks([copy], vi.fn())
  expect(copy.innerHTML).toBe(once)
})
