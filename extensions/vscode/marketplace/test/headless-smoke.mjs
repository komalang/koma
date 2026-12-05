import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'

const require = createRequire(import.meta.url)
const { chromium } = require(
  require.resolve('playwright', {
    paths: [process.env.KOMA_LANGUAGE_CHECKOUT ?? import.meta.dirname],
  }),
)

const [origin, folder, tokenFile, server] = process.argv.slice(2)
const url = new URL(origin)
assert.equal(url.hostname, '127.0.0.1')
url.searchParams.set('tkn', (await readFile(tokenFile, 'utf8')).trim())
url.searchParams.set('folder', resolve(folder))

const browser = await chromium.launch({ headless: true })
const dark = process.env.KOMA_PREVIEW_SMOKE_APPEARANCE === 'dark'
const appearance = dark ? 'dark' : 'light'
const viewport = dark ? { width: 1040, height: 700 } : { width: 1280, height: 720 }
const page = await browser.newPage({ deviceScaleFactor: 2, viewport, colorScheme: appearance })
try {
  page.setDefaultTimeout(20_000)
  await page.route('**/*', async (route) => {
    const request = new URL(route.request().url())
    if (request.origin === url.origin) return route.continue()
    // Serve the matching VS Code build's stock Webview shell without contacting its CDN.
    const name = request.pathname.match(
      /\/webview\/browser\/pre\/(index\.html|fake\.html|service-worker\.js)$/,
    )?.[1]
    if (name && request.hostname.endsWith('.vscode-cdn.net'))
      return route.fulfill({
        path: resolve(server, 'out/vs/workbench/contrib/webview/browser/pre', name),
        contentType: name.endsWith('.js') ? 'text/javascript' : 'text/html',
      })
    return route.abort()
  })
  await page.goto(url.href)
  const file = page.getByRole('treeitem').filter({ hasText: 'fictional.koma' }).first()
  await file.waitFor()
  const manage = page.getByText('Manage', { exact: true })
  await manage.waitFor()
  if (await manage.isVisible()) {
    await manage.click()
    await page.getByRole('button', { name: 'Trust', exact: true }).click()
    await manage.waitFor({ state: 'hidden' })
    await page.keyboard.press('Escape')
  }
  await file.dblclick()
  await page
    .locator('[id="status.editor.mode"]')
    .getByText('Koma', { exact: true })
    .waitFor()
    .catch(async (error) => {
      console.log('Fixture workbench:', (await page.locator('body').innerText()).slice(0, 850))
      throw error
    })
  const rendered = await page.waitForFunction(() => {
    const lines = [...document.querySelectorAll('.monaco-editor .view-line')]
    const comment = lines.find((line) => /Fictional\s+syntax/.test(line.textContent))
    const title = lines.find((line) => /Fictional\s+slide/.test(line.textContent))
    const commentToken = comment?.querySelector('span[class^="mtk"]')
    const tagToken = [...(title?.querySelectorAll('span[class^="mtk"]') ?? [])].find(
      (span) => span.textContent === 'title',
    )
    if (!commentToken || !tagToken) return false
    const colors = [commentToken, tagToken].map((span) => getComputedStyle(span).color)
    return colors[0] !== colors[1] && colors
  })
  console.log('Editor token colors:', await rendered.jsonValue())

  const editorLine = (name) => page.locator('.monaco-editor .view-line').filter({ hasText: name })
  await page.getByRole('treeitem').filter({ hasText: 'completion.koma' }).first().dblclick()
  await editorLine(/^\[tit$/).click()
  await page.keyboard.press('Control+Space')
  await page.locator('.suggest-widget').getByText('title', { exact: true }).first().waitFor()
  console.log('LSP completion: title')
  await page.keyboard.press('Escape')
  await file.dblclick()

  const input = page.locator('.quick-input-widget input').first()
  await page.keyboard.press('F1')
  await input.fill('>View: Toggle Problems')
  await page.getByText('View: Toggle Problems', { exact: true }).first().waitFor()
  await page.keyboard.press('Enter')
  const diagnostic = page.getByText(/unknown-setting: fictional-setting/).first()
  await diagnostic.waitFor()
  console.log('LSP diagnostic: unknown-setting')
  await editorLine(/Fictional\s+slide/).click()
  await page.keyboard.press('F1')
  await input.fill('>Open Preview to the Side')
  await page
    .locator('.quick-input-list')
    .getByText(/Open Preview to the Side/)
    .first()
    .waitFor()
  await page.keyboard.press('Enter')
  let preview
  for (let attempt = 0; attempt < 100 && !preview; attempt++) {
    for (const frame of page.frames()) {
      if (
        await frame
          .locator('#preview[data-revision] .slide')
          .count()
          .catch(() => 0)
      ) {
        preview = frame
        break
      }
    }
    if (!preview) await new Promise((resolve) => setTimeout(resolve, 100))
  }
  if (!preview) {
    for (const frame of page.frames().filter((frame) => frame.url().includes('vscode-cdn'))) {
      console.log(
        'Webview frame body:',
        (
          await frame
            .locator('body')
            .innerText()
            .catch(() => '')
        ).slice(0, 160),
      )
    }
  }
  assert.ok(preview, 'installed extension rendered slides inside its Webview')
  const slides = preview.locator('#preview > .slide')
  const shown = preview.locator('#preview > .slide:not([hidden])')
  await shown
    .getByText('Fictional slide', { exact: true })
    .waitFor()
    .catch(async (error) => {
      console.log(
        'Preview state:',
        await preview.locator('#preview').evaluate((node) => ({
          width: node.clientWidth,
          height: node.clientHeight,
          revision: node.dataset.revision,
          page: node.previousElementSibling?.textContent,
          slides: [...node.querySelectorAll('.slide')].map((slide) => ({
            hidden: slide.hidden,
            text: slide.textContent?.slice(0, 180),
          })),
        })),
      )
      if (process.env.KOMA_PREVIEW_SMOKE_PNG)
        await page.screenshot({ path: process.env.KOMA_PREVIEW_SMOKE_PNG })
      throw error
    })
  await shown.locator('[data-math-status="ready"] svg').waitFor()
  assert.ok(
    await shown
      .locator('img')
      .first()
      .evaluate((img) => img.complete && img.naturalWidth > 0),
  )
  console.log('Offline Webview: slide, rendered formula and local SVG')
  await preview.locator(`body.vscode-${appearance}`).waitFor()
  assert.equal(await slides.count(), 2, 'LANG-003: the column-zero separator creates two slides')
  assert.equal(await page.getByText(/flow-over-slots/).count(), 0, 'no LANG-008 overlap warning')
  async function checkPage(position, screenshotSuffix) {
    assert.equal(await shown.count(), 1, 'only one slide is visible')
    assert.equal(await preview.locator('#position').textContent(), position)
    const geometry = await shown.evaluate((slide) => {
      const css = getComputedStyle(slide)
      const bounds = slide.getBoundingClientRect()
      const panel = slide.parentElement.getBoundingClientRect()
      const title = slide.querySelector('[data-slot="title"]').getBoundingClientRect()
      const main = slide.querySelector('[data-slot="main"]').getBoundingClientRect()
      return {
        style: css.outlineStyle,
        color: css.outlineColor,
        offset: parseFloat(css.outlineOffset),
        width: parseFloat(css.outlineWidth) * (bounds.width / slide.offsetWidth),
        widthDelta: Math.abs(bounds.width - panel.width),
        heightDelta: Math.abs(bounds.height - panel.height),
        gap: main.top - title.bottom,
      }
    })
    assert.equal(geometry.style, 'solid', 'VSC-002: the slide edge is visible')
    assert.ok(
      geometry.offset < 0 && geometry.width > 0.7 && geometry.width < 1.3,
      JSON.stringify(geometry),
    )
    assert.ok(geometry.widthDelta < 1 && geometry.heightDelta < 1, JSON.stringify(geometry))
    assert.ok(geometry.gap >= -0.5, JSON.stringify(geometry))
    console.log(position, screenshotSuffix, geometry)
    if (process.env.KOMA_PREVIEW_SMOKE_PNG)
      await page.screenshot({
        path: process.env.KOMA_PREVIEW_SMOKE_PNG.replace(/\.png$/, `-${screenshotSuffix}.png`),
      })
  }
  await checkPage('1 / 2', `${appearance}-1`)
  await preview.getByRole('button', { name: 'Next slide' }).click()
  await shown.getByText('Fictional second', { exact: true }).waitFor()
  await checkPage('2 / 2', `${appearance}-2`)
  await preview.getByRole('button', { name: 'Previous slide' }).click()
  await shown.getByText('Fictional slide', { exact: true }).waitFor()
  const title = shown.locator('[data-slot="title"]')
  const reportSize = await title.evaluate((node) => getComputedStyle(node).fontSize)
  await editorLine(/Fictional\s+slide/).click()
  await page.keyboard.press('Meta+a')
  await page.keyboard.insertText(
    '===\ntheme: default\n===\n[title: Live fictional slide]\n[main: A local picture and $x^2$.\n  [image src="figure.svg":]\n]\n+++\n[title: Fictional second]\n',
  )
  await shown.getByText('Live fictional slide', { exact: true }).waitFor()
  await diagnostic.waitFor({ state: 'hidden' })
  const defaultSize = await title.evaluate((node) => getComputedStyle(node).fontSize)
  assert.notEqual(defaultSize, reportSize, 'changing the theme changes the drawing')
  console.log(
    'Preview navigation and live source update; Report / Default title font sizes:',
    reportSize,
    defaultSize,
  )
  if (process.env.KOMA_PREVIEW_SMOKE_PNG)
    await page.screenshot({ path: process.env.KOMA_PREVIEW_SMOKE_PNG })
  console.log(
    'PASS installed VSIX: offline rendering, local image, math, live edits, paging, syntax, completion and diagnostics',
  )
} catch (error) {
  if (process.env.KOMA_PREVIEW_SMOKE_PNG)
    await page.screenshot({
      path: process.env.KOMA_PREVIEW_SMOKE_PNG.replace(/\.png$/, '-failure.png'),
    })
  throw error
} finally {
  await browser.close()
}
