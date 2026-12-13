import assert from 'node:assert/strict'
import test from 'node:test'
import { loadSource } from './load-source.mjs'

const { pdfArgs, pdfBrowser, printPdf, BrowserMissing, BROWSER_MISSING_ADVICE } =
  await loadSource('export-pdf')

test('PDF printing runs a local browser headless, offline, with a throwaway profile', () => {
  const args = pdfArgs('/tmp/x/deck.html', '/tmp/x/deck.pdf', '/tmp/x/profile')
  assert.ok(args.includes('--headless'))
  assert.ok(args.includes('--no-pdf-header-footer'))
  assert.ok(args.includes('--host-resolver-rules=MAP * ~NOTFOUND'))
  assert.ok(args.includes('--user-data-dir=/tmp/x/profile'))
  assert.ok(args.includes('--print-to-pdf=/tmp/x/deck.pdf'))
  assert.equal(args.at(-1), 'file:///tmp/x/deck.html')
})

test('A missing browser is an actionable error', () => {
  assert.throws(
    () => pdfBrowser({ KOMA_CHROMIUM_EXECUTABLE_PATH: '/nowhere/chrome' }),
    (error) => error instanceof BrowserMissing,
  )
  assert.match(BROWSER_MISSING_ADVICE, /Chrome, Chromium or Microsoft Edge/)
  assert.match(BROWSER_MISSING_ADVICE, /KOMA_CHROMIUM_EXECUTABLE_PATH/)
})

let browser
try {
  browser = pdfBrowser()
} catch {}

test('A local browser prints one page per slide at the deck size', { skip: !browser && 'no local Chrome, Chromium or Edge' }, async () => {
  const slide = (text) =>
    `<section class="slide" style="width:1920px;height:1080px;background:#123">${text}</section>`
  const html = `<!doctype html><style>@page { size: 1920px 1080px; margin: 0 } html, body { margin: 0 } .slide { break-after: page; contain: size } .slide:last-child { break-after: auto }</style>${slide('One')}${slide('Two')}`
  const pdf = (await printPdf(browser, html)).toString('latin1')
  assert.ok(pdf.startsWith('%PDF-'))
  const pages = pdf.match(/\/Type\s*\/Page\b/g) ?? []
  assert.equal(pages.length, 2)
  const box = /\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/.exec(pdf)
  assert.ok(box, 'the PDF has a page box')
  assert.ok(Math.abs(Number(box[1]) - 1440) < 2 && Math.abs(Number(box[2]) - 810) < 2, box[0])
})
