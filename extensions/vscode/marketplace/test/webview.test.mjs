import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { loadSource } from './load-source.mjs'
import { playwright, startHarness } from './webview-harness.mjs'

const { releaseResources } = await loadSource('preview-resources')
const { pdfBrowser, printPdf } = await loadSource('export-pdf')
let chromium
try {
  chromium = await playwright().chromium.launch({ headless: true })
} catch {}
let browser
try {
  browser = pdfBrowser()
} catch {}

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)
const deck = `===
theme: talk
css: style.css
===
[title: Styled deck]
[main:
  [box.card: Inline $x^2$ math]
]
+++
[title: Second slide]
[main: Second]
`

test('The built Webview draws css: styles, pages, zooms, jumps and exports', { skip: !chromium && 'Playwright Chromium is not installed', timeout: 120_000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'koma-webview-'))
  await writeFile(join(dir, 'deck.koma'), deck)
  await writeFile(join(dir, 'style.css'), '.card { color: rgb(200, 30, 40); background-image: url(dot.png); }\n')
  await writeFile(join(dir, 'dot.png'), PNG)
  const harness = await startHarness()
  const page = await chromium.newPage({ viewport: { width: 900, height: 600 } })
  t.after(async () => {
    await chromium.close()
    await harness.close()
    await rm(dir, { recursive: true, force: true })
  })
  page.setDefaultTimeout(30_000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(harness.origin)
  await page.waitForFunction(() => window.sent.some((message) => message.kind === 'ready'))
  const { watched: _watched, ...resources } = await releaseResources(deck, join(dir, 'deck.koma'))
  await page.evaluate((snapshot) => postMessage(snapshot, '*'), {
    kind: 'snapshot',
    revision: 1,
    text: deck,
    name: 'deck.koma',
    ...resources,
  })
  const position = page.locator('#position')
  await page.locator('#preview[data-revision="1"] .slide').first().waitFor()
  assert.equal(await position.textContent(), '1 / 2')
  const card = page.locator('#preview > .slide:not([hidden]) .card')
  assert.equal(await card.evaluate((node) => getComputedStyle(node).color), 'rgb(200, 30, 40)')
  assert.match(await card.evaluate((node) => getComputedStyle(node).backgroundImage), /data:image\/png/)

  // Quiet toolbar: no borders, transparent icon buttons.
  const button = await page.locator('#next').evaluate((node) => {
    const css = getComputedStyle(node)
    return { border: css.borderTopWidth, background: css.backgroundColor }
  })
  assert.deepEqual(button, { border: '0px', background: 'rgba(0, 0, 0, 0)' })
  assert.equal(await page.locator('.toolbar').evaluate((node) => node.offsetHeight), 36)

  // Keyboard navigation and zoom.
  await page.locator('#viewport').click()
  await page.keyboard.press('ArrowRight')
  assert.equal(await position.textContent(), '2 / 2')
  await page.keyboard.press('Home')
  assert.equal(await position.textContent(), '1 / 2')
  await page.keyboard.press('End')
  assert.equal(await position.textContent(), '2 / 2')
  await page.keyboard.press('PageUp')
  assert.equal(await position.textContent(), '1 / 2')
  const zoom = page.locator('#zoom')
  const width = () => page.locator('#preview').evaluate((node) => node.offsetWidth)
  const fitWidth = await width()
  await page.keyboard.press('ControlOrMeta+Equal')
  assert.equal(await zoom.textContent(), '110%')
  await page.locator('#zoom-in').click()
  assert.equal(await zoom.textContent(), '125%')
  assert.ok(Math.abs((await width()) - fitWidth * 1.25) < 2)
  await page.keyboard.press('ControlOrMeta+Minus')
  assert.equal(await zoom.textContent(), '110%')
  await zoom.click()
  assert.equal(await zoom.textContent(), 'Fit')
  assert.equal(await width(), fitWidth)

  // Page-number jump: Enter jumps, Escape cancels.
  await position.click()
  const jump = page.locator('#jump')
  await jump.fill('2')
  await jump.press('Enter')
  assert.equal(await position.textContent(), '2 / 2')
  await position.click()
  await jump.fill('1')
  await jump.press('Escape')
  assert.equal(await position.textContent(), '2 / 2')
  assert.ok(await jump.isHidden())

  // Cursor sync from the host.
  await page.evaluate(() => postMessage({ kind: 'reveal', page: 0 }, '*'))
  await page.waitForFunction(() => document.getElementById('position').textContent === '1 / 2')

  // Export menu posts the chosen format to the host.
  await page.locator('#export').click()
  const items = page.getByRole('menuitem')
  assert.deepEqual(await items.allTextContents(), ['PDF', 'HTML', 'PowerPoint (.pptx)'])
  await page.getByRole('menuitem', { name: 'HTML' }).click()
  assert.ok(await page.locator('#export-menu').isHidden())
  assert.deepEqual(await page.evaluate(() => window.sent.at(-1)), { kind: 'export', format: 'html' })

  const reply = async (id, drawing) => {
    await page.evaluate((message) => postMessage(message, '*'), { kind: 'draw-export', id, drawing })
    const handle = await page.waitForFunction(
      (id) => window.sent.find((message) => message.id === id),
      id,
      { timeout: 60_000 },
    )
    return handle.jsonValue()
  }
  const drawExport = async (id, drawing) => {
    const result = await reply(id, drawing)
    assert.equal(result.kind, 'exported', result.message)
    return result
  }
  const html = await drawExport(1, 'html')
  assert.equal(html.encoding, 'utf8')
  assert.match(html.data, /rgb\(200, 30, 40\)/, 'the css: file is in the exported HTML')
  assert.doesNotMatch(html.data, /padding: 0px 20px/, 'VS Code Webview defaults are not exported')
  assert.ok(await page.locator('style#_defaultStyles').count(), 'Webview defaults are restored')
  const exported = await chromium.newPage({ viewport: { width: 960, height: 540 } })
  await exported.setContent(html.data)
  assert.equal(
    await exported.locator('.slide:not([hidden]) .card').evaluate((node) => getComputedStyle(node).color),
    'rgb(200, 30, 40)',
  )
  assert.equal(await exported.locator('.toolbar').count(), 0)
  await exported.close()

  // PowerPoint refuses what it cannot hold as drawn, and says so (CLI-007).
  const refused = await reply(2, 'pptx')
  assert.equal(refused.kind, 'export-failed')
  assert.match(refused.message, /PowerPoint cannot hold page 1: a CSS background image/)
  await page.evaluate((snapshot) => postMessage(snapshot, '*'), {
    kind: 'snapshot',
    revision: 2,
    text: deck,
    name: 'deck.koma',
    images: [],
    cssFiles: [['style.css', '.card { color: rgb(200, 30, 40); }']],
  })
  await page.locator('#preview[data-revision="2"] .slide').first().waitFor()
  const pptx = await drawExport(4, 'pptx')
  const zip = Buffer.from(pptx.data, 'base64')
  assert.equal(zip.subarray(0, 2).toString(), 'PK')
  assert.ok(zip.includes('ppt/slides/slide2.xml'))

  const print = await drawExport(5, 'print-html')
  assert.match(print.data, /@page \{ size: 1920px 1080px; margin: 0; \}/)
  if (browser) {
    const pdf = (await printPdf(browser, print.data)).toString('latin1')
    assert.equal((pdf.match(/\/Type\s*\/Page\b/g) ?? []).length, 2)
  }
  assert.deepEqual(errors, [])
})
