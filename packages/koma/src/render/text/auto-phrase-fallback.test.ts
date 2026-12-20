// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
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

/** The pieces `text` is drawn in, with BudouX's own Japanese model. */
async function piecesOf(text: string): Promise<string[]> {
  const { breaksIn } = await fallback(false)
  const { Parser, jaModel } = await import('budoux')
  const parser = new Parser(jaModel)
  const offsets = breaksIn(text, (value) => parser.parse(value))
  return [0, ...offsets].map((from, index) => text.slice(from, offsets[index] ?? text.length))
}

it('THM-001: breaks a compound joined by a middle dot after the dot, not inside the word after it', async () => {
  // BudouX alone gives 大離調・強|駆動で, cutting 強 off from 駆動.
  expect(await piecesOf('大離調・強駆動で')).toEqual(['大離調・', '強駆動で'])
  const long = await piecesOf('固定周波数・大離調超伝導量子ビット系における')
  expect(long[0]).toBe('固定周波数・')
  expect(long.join('')).toBe('固定周波数・大離調超伝導量子ビット系における')
  const list = await piecesOf('読み出し・制御・測定を行う')
  expect(list.slice(0, 2)).toEqual(['読み出し・', '制御・'])
})

it('THM-001: never starts a line with a middle dot, and leaves letters and digits around one unbroken', async () => {
  const { breaksIn } = await fallback(false)
  const everywhere = (value: string) => [...value]
  for (const text of ['大離調・強駆動で', '読み出し・・制御', 'A・Bを比較', '図1・2を参照']) {
    const offsets = breaksIn(text, everywhere)
    for (const at of offsets) expect(text[at], text).not.toBe('・')
  }
  const none = (value: string) => [value]
  expect(breaksIn('A・Bを比較', none)).toEqual([])
  expect(breaksIn('図1・2を参照', none)).toEqual([])
  expect(breaksIn('読み出し・・制御', none)).toEqual([6])
  expect(breaksIn('https://example.com/量子・制御', none)).toEqual([])
})

it('AGE-1548 THM-001 TBL-002: fallback disables WebKit text-wrap-style: pretty outside title/subtitle slots', () => {
  const boxesCss = readFileSync('packages/koma/src/render/styles/slide-boxes-figures.css', 'utf8')
  const rules = [
    ...boxesCss.matchAll(
      /:where\(\s*\.slide:lang\(ja\)\s*\[data-auto-phrase-fallback\]:not\([\s\S]*?\)\s*\)\s*\{[^}]*\}/g,
    ),
  ].map((match) => match[0])
  const wrapRule = rules.find((rule) => rule.includes('text-wrap-style: auto'))
  expect(wrapRule).toBeDefined()
  expect(wrapRule).toContain('[data-slot="title"]')
  expect(wrapRule).toContain('[data-slot="subtitle"]')
})

it('AGE-1551 EXP-001 THM-001 THM-024: requirePhraseBreaks loads BudouX before fitSlots so no late refit fires', async () => {
  const module = await fallback(false)
  const slide = page('<p>日本語の文節で自然に折り返すテスト</p>')
  await module.requirePhraseBreaks(slide)
  expect(slide.querySelector('wbr')).not.toBeNull()
  const refit = vi.fn()
  module.drawPhraseBreaks([slide], refit)
  await new Promise((resolve) => setTimeout(resolve, 20))
  expect(refit).not.toHaveBeenCalled()
})

it('AGE-1551 EXP-001 THM-001 THM-024: late async refit skips roots hidden with display: none', async () => {
  const module = await fallback(false)
  const visible = page('<p>表示中のスライド</p>')
  const hidden = document.createElement('div')
  hidden.innerHTML = '<section class="slide" lang="ja"><p>印刷待機中のスライド</p></section>'
  document.body.append(hidden)
  const refit = vi.fn()
  module.drawPhraseBreaks([visible, hidden], refit)
  // PrintDeck removes inline display: block right after fitSlots, letting @media screen hide it.
  hidden.style.display = 'none'
  await vi.waitFor(() => expect(refit).toHaveBeenCalledTimes(1))
  expect(refit).toHaveBeenCalledWith([visible])
})
