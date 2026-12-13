import assert from 'node:assert/strict'
import test from 'node:test'
import { playwright, startHarness } from './webview-harness.mjs'

let chromium
try {
  chromium = await playwright().chromium.launch({ headless: true })
} catch {}
const skip = !chromium && 'Playwright Chromium is not installed'

const PNG = `data:image/png;base64,${Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
).toString('base64')}`
const SLIDES = 12
const deck = Array.from(
  { length: SLIDES },
  (_, i) =>
    `[title: Slide ${i + 1}]\n[main:\n  Formula $\\sum_{k=1}^{${i + 2}} k^2 = \\frac{n(n+1)(2n+1)}{6}$ and $e^{i\\pi} + ${i} = ${i - 1}$.\n${
      i === 2 ? '  [image src="late.png":]\n' : ''
    }]`,
).join('\n+++\n')

/**
 * A page with the built Webview that records every slide drawing started (`window.drawings`)
 * and every slide shown with how many drawings had started then (`window.mounts`).
 */
async function open(t) {
  const harness = await startHarness()
  const page = await chromium.newPage({ viewport: { width: 900, height: 600 } })
  page.setDefaultTimeout(30_000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  t.after(async () => {
    await page.close()
    await harness.close()
  })
  await page.goto(harness.origin)
  await page.waitForFunction(() => window.sent.some((message) => message.kind === 'ready'))
  await page.evaluate(() => {
    window.drawings = []
    window.mounts = []
    const title = (node) => node.querySelector?.('.slide')?.textContent.match(/Slide \d+/)?.[0]
    new MutationObserver((records) => {
      for (const record of records)
        for (const node of record.addedNodes) {
          if (node.classList?.contains('preview-staging')) window.drawings.push(title(node))
          else if (record.target.id === 'preview' && node.classList?.contains('slide'))
            window.mounts.push({ title: node.textContent.match(/Slide \d+/)?.[0], drawn: window.drawings.length })
        }
    }).observe(document.body, { childList: true, subtree: true })
  })
  const post = (message) => page.evaluate((message) => postMessage(message, '*'), message)
  const shown = () => page.locator('#preview > .slide').textContent().then((text) => text.match(/Slide \d+/)?.[0])
  const drawings = () => page.evaluate(() => window.drawings)
  const mounts = () => page.evaluate(() => window.mounts)
  /** The drawings started when `title` was first shown. */
  const drawnBefore = (title) =>
    page.evaluate((title) => window.drawings.slice(0, window.mounts.find((mount) => mount.title === title)?.drawn), title)
  return { page, post, shown, drawings, mounts, drawnBefore, errors }
}

test('The first paint draws only the shown slide; others are drawn on demand or when idle', { skip, timeout: 120_000 }, async (t) => {
  const { page, post, shown, drawings, mounts, drawnBefore, errors } = await open(t)
  await post({ kind: 'reveal', page: 4 })
  await post({ kind: 'snapshot', revision: 1, text: deck, name: 'deck.koma', images: [] })
  await page.locator('#preview[data-revision="1"] > .slide').waitFor()
  assert.equal(await page.locator('#position').textContent(), `5 / ${SLIDES}`)
  assert.equal(await shown(), 'Slide 5')
  assert.equal(await page.locator('#preview > .slide').count(), 1, 'only one slide is in the preview')
  assert.deepEqual(await drawnBefore('Slide 5'), ['Slide 5'], 'only the shown slide was drawn before it appeared')
  assert.ok(await page.locator('#preview > .slide [data-math-tex] > *').count(), 'its formulas are typeset')

  // When idle, the next and the previous slides are drawn ahead, and nothing else.
  await page.waitForFunction(() => window.drawings.length >= 3)
  await page.waitForTimeout(300)
  assert.deepEqual(await drawings(), ['Slide 5', 'Slide 6', 'Slide 4'])

  // A slide drawn ahead or before is shown at once, without drawing it again.
  await page.locator('#viewport').click()
  await page.keyboard.press('ArrowRight')
  assert.equal(await shown(), 'Slide 6')
  await page.keyboard.press('ArrowLeft')
  assert.equal(await shown(), 'Slide 5')
  assert.equal((await drawings()).filter((title) => title === 'Slide 6').length, 1)

  // A slide not drawn yet is drawn on demand; the toolbar follows at once.
  await page.keyboard.press('End')
  assert.equal(await page.locator('#position').textContent(), `${SLIDES} / ${SLIDES}`)
  await page.waitForFunction((last) => document.querySelector('#preview > .slide')?.textContent.includes(last), `Slide ${SLIDES}`)
  assert.ok((await drawings()).includes(`Slide ${SLIDES}`))
  assert.equal(await page.locator('#preview > .slide').count(), 1)
  assert.deepEqual(
    (await page.evaluate(() => window.sent)).filter((message) => message.kind === 'page').map((message) => message.page).slice(-3),
    [5, 4, SLIDES - 1],
    'the host is told the shown slide, to send its pictures first',
  )

  // An edit draws the shown slide again, from the new text, without the others.
  const before = (await drawings()).length
  await post({ kind: 'snapshot', revision: 2, text: deck.replace(`Slide ${SLIDES}]`, `Slide ${SLIDES} edited]`), name: 'deck.koma', images: [] })
  await page.locator('#preview[data-revision="2"] > .slide').waitFor()
  assert.match(await page.locator('#preview > .slide').textContent(), /edited/)
  assert.deepEqual((await drawings()).slice(before, before + 1), [`Slide ${SLIDES}`])
  assert.ok((await mounts()).length >= 4)
  assert.deepEqual(errors, [])
})

test('Rapid paging supersedes the slides passed over', { skip, timeout: 120_000 }, async (t) => {
  const { page, post, shown, drawings, mounts, drawnBefore, errors } = await open(t)
  await post({ kind: 'snapshot', revision: 1, text: deck, name: 'deck.koma', images: [] })
  await page.locator('#preview[data-revision="1"] > .slide').waitFor()
  await page.waitForFunction(() => window.drawings.length >= 2)

  // Keys pressed together: only the slide finally shown is drawn.
  const drawn = (await drawings()).length
  await page.evaluate(() => {
    for (const key of ['End', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft'])
      dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
  })
  assert.equal(await page.locator('#position').textContent(), `9 / ${SLIDES}`)
  await page.waitForFunction(() => document.querySelector('#preview > .slide')?.textContent.includes('Slide 9'))
  assert.deepEqual((await drawnBefore('Slide 9')).slice(drawn), ['Slide 9'], 'the slides passed over were not drawn')

  await page.waitForTimeout(300)
  // Paging on while a slide is being drawn cancels that drawing: it is never shown.
  await page.evaluate(
    () =>
      new Promise((done) => {
        const before = window.drawings.length
        postMessage({ kind: 'reveal', page: 4 }, '*')
        const wait = () => {
          if (window.drawings.slice(before).includes('Slide 5')) {
            dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
            done()
          } else requestAnimationFrame(wait)
        }
        wait()
      }),
  )
  await page.waitForFunction(() => document.querySelector('#preview > .slide')?.textContent.includes('Slide 12'))
  await page.waitForTimeout(300)
  assert.equal(await shown(), 'Slide 12')
  assert.equal(await page.locator('#position').textContent(), `${SLIDES} / ${SLIDES}`)
  assert.ok((await drawings()).includes('Slide 5'), 'slide 5 had started drawing')
  assert.ok(!(await mounts()).some((mount) => mount.title === 'Slide 5'), 'the superseded slide is never shown')
  assert.equal(await page.locator('#preview-status').textContent(), '')
  assert.deepEqual(errors, [])
})

test('Pictures that follow the snapshot are drawn when they come and are in every export', { skip, timeout: 120_000 }, async (t) => {
  const { page, post, shown, errors } = await open(t)
  const picture = page.locator('#preview > .slide img')
  // The snapshot holds the shown slide's pictures; late.png, on slide 3, follows.
  await post({
    kind: 'snapshot',
    revision: 1,
    text: deck,
    name: 'deck.koma',
    images: [],
    imageKeys: ['late.png'],
    pendingImages: ['late.png'],
  })
  await page.locator('#preview[data-revision="1"] > .slide').waitFor()
  await page.locator('#viewport').click()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await page.waitForFunction(() => document.querySelector('#preview > .slide')?.textContent.includes('Slide 3'))
  assert.equal(await picture.count(), 0, 'a picture still to come is not drawn yet')

  // An export waits for every picture of the deck.
  await post({ kind: 'draw-export', id: 1, drawing: 'html' })
  await page.waitForTimeout(300)
  assert.equal(await page.evaluate(() => window.sent.some((message) => message.id === 1)), false)

  // The picture comes: the shown slide is drawn again with it, and the export goes on.
  await post({ kind: 'images', revision: 1, images: [['late.png', PNG]], imageKeys: ['late.png'] })
  await page.waitForFunction(() => document.querySelector('#preview > .slide img')?.src.startsWith('data:image/png'))
  assert.equal(await shown(), 'Slide 3')
  const html = await (await page.waitForFunction(() => window.sent.find((message) => message.id === 1), null, { timeout: 60_000 })).jsonValue()
  assert.equal(html.kind, 'exported', html.message)
  assert.ok(html.data.includes(PNG), 'the export has the picture that followed')
  for (let i = 1; i <= SLIDES; i++) assert.ok(html.data.includes(`Slide ${i}<`), `the export has slide ${i}`)

  // An edit sends no picture again: the Webview keeps the one it holds.
  await post({ kind: 'snapshot', revision: 2, text: `${deck}\n`, name: 'deck.koma', images: [], imageKeys: ['late.png'] })
  await page.locator('#preview[data-revision="2"] > .slide').waitFor()
  assert.match(await picture.getAttribute('src'), /^data:image\/png/)
  await post({ kind: 'draw-export', id: 2, drawing: 'print-html' })
  const print = await (await page.waitForFunction(() => window.sent.find((message) => message.id === 2), null, { timeout: 60_000 })).jsonValue()
  assert.equal(print.kind, 'exported', print.message)
  assert.ok(print.data.includes(PNG))

  // A picture the deck no longer names is dropped.
  await post({ kind: 'snapshot', revision: 3, text: `${deck}\n\n`, name: 'deck.koma', images: [], imageKeys: [] })
  await page.locator('#preview[data-revision="3"] > .slide').waitFor()
  assert.equal(await picture.count(), 0)
  assert.deepEqual(errors, [])
})

test.after(() => chromium?.close())
