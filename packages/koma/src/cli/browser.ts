/**
 * Drawing for the command line (ADR-0019, CLI-007): the app's export page in headless
 * Chromium, with the deck's folder served beside it and nothing else reachable. Playwright,
 * which the browser tests use, is needed here and nowhere else in the command line.
 */
import { lstat, readFile, realpath } from 'node:fs/promises'
import { basename, extname, join, resolve } from 'node:path'
import type { Browser } from 'playwright'
import type { Finding } from '../core/lang/core'
import { readKomaTheme } from '../core/lang/semantics/pages/koma-theme'
import { buildDeck } from '../core/model/deck'
import type { PdfLayout } from '../core/model/resources/pdf-layout'
import { tableReferences } from '../core/model/resources/table-resources'
import { SHIPPED_TEXT_FONT_ROLES, unshippedTextFont } from '../core/model/text-font-roles'
import { assetPath, MAX_ASSET_BYTES, MAX_DOCUMENT_BYTES } from '../io/public/document-assets'
import type { DocumentByteFile } from '../io/public/document-files'
import { loadTableResources } from '../io/public/table-resources'
import { themeSnapshotReference, verifyThemeSnapshot } from '../io/public/theme-snapshot'
import { browserLaunchOptions } from './browser-options'
import { pagePictures } from './browser-pictures'
import { localFiles, resourceType } from './local-files'
import { packageFiles } from './package-files'
import { toPrintMedia } from './print-media'

/**
 * What a deck is drawn to: one file (CLI-007), a picture per page (CLI-006), or only what the
 * drawing finds (CLI-008).
 */
export type Format =
  | 'html'
  | 'pdf'
  | 'pptx'
  | 'png'
  | 'layout'
  | 'motion-findings'
  | 'role-findings'
  | 'theme-package'

export interface ExportJob {
  file: string
  text: string
  reference?: string
  /** A validated package's complete resource snapshot, never mixed with local files. */
  packageAssets?: readonly DocumentByteFile[]
  to: Format
  /** For pictures: the pages to draw, counted from 1; all of them when absent. */
  pages?: readonly number[]
  /** For pictures: the widest a picture may be, in pixels; a wider page is drawn reduced. */
  width?: number
  /** The installed browser to draw with (CLI-012); the configured or default one when absent. */
  browser?: string
  /** For PDF: handout/notes layout (EXP-001). Defaults to `'slides'`. */
  pdfLayout?: PdfLayout | undefined
  /** For PDF: include `skip: true` slides when true (default false). */
  includeSkipped?: boolean | undefined
  /** For PDF: one page per build stage of each stepped slide (default false). */
  includeSteps?: boolean | undefined
}

/**
 * What the export page reports: a picture that cannot be read, a theme folder not served, text
 * that runs out of its koma (CLI-008), with the line the koma starts on.
 */
interface ExportProblem {
  page?: number
  code: string
  detail: string
  /** A note rather than a warning, as `column-fill-unused` is (LYT-021). */
  level?: 'note'
  line?: number
  /** For `text-shrunk`: the room its text needs at full size, in page pixels. */
  widen?: { px: number }
  taller?: { px: number }
  both?: true
}

export type ExportResult = (
  | {
      bytes: Uint8Array
      /** What the export says of the file without refusing it (INS-014). */
      cautions?: readonly string[]
    }
  | { themeFiles: DocumentByteFile[] }
  /** A picture per page asked for, with its page's number, and how many pages the deck has. */
  | { pictures: { page: number; png: Uint8Array }[]; count: number }
  | { problems: ExportProblem[]; findings?: readonly Finding[] }
) & { findings?: readonly Finding[] }

/** Where the app's pages come from: the built app on disk, or a server already running. */
export type AppSource = { dist: string } | { url: string }

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.wasm': 'application/wasm',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.json': 'application/json',
}

/** The deck's folder, under the app's origin, where its pictures are asked for. */
const DOC = '/.koma-doc/'

interface ExportApi {
  themePackage(input: unknown): Promise<{ path: string; bytes: number[] }[]>
  problems(input: unknown): Promise<ExportProblem[]>
  layout(input: unknown): Promise<ExportProblem[]>
  findings(input: unknown): Promise<readonly Finding[]>
  html(input: unknown): Promise<string>
  pptxOrRefusal(
    input: unknown,
  ): Promise<{ pptx: string; cautions: string[] } | { problems: ExportProblem[] }>
  print(input: unknown, options?: { mathText?: boolean }): Promise<void>
}

type EW = Window & { komaExport?: ExportApi }

import { deckCssFiles } from '../core/lang/css/deck-css'
import { readDeckCssFiles } from '../io/public/deck-css-files'
import { type ExportFiles, type ExportThemeFiles, readExportTheme } from './export-theme'

/** Built application files also refuse traversal and symbolic links. */
async function appFile(root: string, path: string): Promise<Buffer> {
  let full = await realpath(root)
  for (const name of path.split('/')) {
    if (
      !name ||
      name.startsWith('.') ||
      /[\\:]/.test(name) ||
      [...name].some((char) => char.charCodeAt(0) < 32)
    )
      throw new Error('Path is not available')
    full = join(full, name)
    if ((await lstat(full)).isSymbolicLink()) throw new Error('Symbolic links are not available')
  }
  const stat = await lstat(full)
  if (!stat.isFile() || stat.size > MAX_DOCUMENT_BYTES) throw new Error('File is unavailable')
  return readFile(full)
}

/** Plan with approved names, then read and validate only the selected dependency closure. */
async function themeClosure(
  files: ExportFiles,
  reference: string,
  evaluate: (input: {
    reference: string
    files: { path: string; bytes: number[] }[]
  }) => Promise<{ path: string; bytes: number[] }[]>,
  expectedSource?: string,
): Promise<DocumentByteFile[]> {
  const path = assetPath(reference.replace(/^\.\//, ''))
  if (path !== 'theme.koma' && !path.endsWith('/theme.koma'))
    throw Error('Theme freezing requires an explicit theme.koma reference')
  const prefix = path.slice(0, -'theme.koma'.length)
  const source = path === files.name ? await files.read(path) : await files.readTheme(path)
  if (
    expectedSource !== undefined &&
    new TextDecoder('utf-8', { fatal: true }).decode(source.bytes) !== expectedSource
  )
    throw Error('The theme document changed while preparing export')
  const raw = [{ path, bytes: [...source.bytes] }]
  // The style sheets theme.koma names (LANG-002) are read whole: the plan reads their text.
  const sheets = new Set(
    deckCssFiles(new TextDecoder('utf-8', { fatal: true }).decode(source.bytes)).map(
      (sheet) => `${prefix}${sheet}`,
    ),
  )
  for (const sheet of sheets) raw.push({ path: sheet, bytes: [...(await files.read(sheet)).bytes] })
  for (const candidate of await files.list())
    if (
      candidate.startsWith(prefix) &&
      /\.(png|jpe?g|gif|svg|webp|avif|woff2?|ttf|otf)$/i.test(candidate)
    )
      raw.push({ path: candidate, bytes: [] })
  const planned = await evaluate({ reference, files: raw })
  const selected = []
  let size = 0
  for (const file of planned) {
    const bytes = file.path === path ? source.bytes : (await files.read(file.path)).bytes
    size += bytes.length
    if (size > MAX_DOCUMENT_BYTES) throw Error('Theme dependencies exceed the size limit')
    selected.push({ path: file.path, bytes: [...bytes] })
  }
  return (await evaluate({ reference, files: selected })).map((file) => ({
    path: file.path,
    bytes: new Uint8Array(file.bytes),
  }))
}

/**
 * How a long-running caller holds the browser: `signal` closes it at once, and `ownSignals`
 * leaves Ctrl+C and the like to the caller, which then stops in its own way (CLI-009), instead of
 * Playwright ending the whole process.
 */
export interface BrowserControl {
  signal?: AbortSignal
  ownSignals?: boolean
}

export async function exportInBrowser(
  job: ExportJob,
  app: AppSource,
  control: BrowserControl = {},
): Promise<ExportResult> {
  // Fulfilled entirely by the route below; HTTPS enables verified font bytes via Web Crypto.
  const origin = 'url' in app ? new URL(app.url).origin : 'https://koma.invalid'
  // A document refused here (not a regular .koma file, or not there) never reaches a browser.
  const files: ExportFiles = job.packageAssets
    ? packageFiles(job.file, job.packageAssets)
    : await localFiles(resolve(job.file))
  const reading = Promise.resolve(files)
  // Snapshot rendering and resource delivery share the exact verified, owned byte copies.
  const verifiedBytes = new Map<string, Buffer>()
  let verifiedPrefix: string | undefined
  // The browser starts and loads the export page while the deck and its theme are read here; the
  // page asks for none of the deck's files until it is given the deck.
  const launching: Promise<Browser | undefined> = import('playwright').then(({ chromium }) =>
    chromium.launch({
      ...browserLaunchOptions(job.browser ?? process.env.KOMA_CHROMIUM_EXECUTABLE_PATH, {
        deterministicRaster: job.to === 'png',
      }),
      ...(control.ownSignals
        ? { handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false }
        : {}),
    }),
  )
  // Stopped from outside: the browser closes, and the drawing fails as with a closed browser.
  const stop = () => void launching.then((browser) => browser?.close()).catch(() => {})
  if (control.signal?.aborted) stop()
  control.signal?.addEventListener('abort', stop, { once: true })
  // Met below; a launch that fails is said where the page is needed, never as unhandled.
  launching.catch(() => {})
  const opening = launching.then((browser) => {
    if (!browser) throw new Error('The browser did not start')
    return openExportPage(browser, app, origin, async (name) => {
      const cached = verifiedBytes.get(name)
      if (
        verifiedPrefix &&
        name
          .normalize('NFC')
          .toLowerCase()
          .startsWith(verifiedPrefix.normalize('NFC').toLowerCase()) &&
        !cached
      )
        return { status: 404 }
      const body = cached ?? (await (await reading).read(name)).bytes
      // Preflight and final output must convert the same immutable PDF bytes.
      if (/\.pdf$/i.test(name) && !cached) {
        if (
          body.length > MAX_ASSET_BYTES ||
          [...verifiedBytes.values()].reduce((sum, bytes) => sum + bytes.length, body.length) >
            MAX_DOCUMENT_BYTES
        )
          return { status: 413 }
        verifiedBytes.set(name, Buffer.from(body))
      }
      return { body }
    })
  })
  // Met where the page is needed; when nothing is drawn after all, closing the browser ends it.
  opening.catch(() => {})
  try {
    return await drawInPage(job, origin, reading, opening, verifiedBytes, (prefix) => {
      verifiedPrefix = prefix
    })
  } finally {
    // Waits for a launch still under way, so no browser outlives the export, whether it drew,
    // refused the deck or failed; closing never replaces what the export says.
    control.signal?.removeEventListener('abort', stop)
    const browser = await launching.catch(() => undefined)
    await browser?.close().catch(() => {})
  }
}

/** A deck's file as the route serves it: its bytes, or a status when it is not served. */
type DocResponse = { body: Buffer } | { status: number }

/**
 * The export page loaded in headless Chromium, with every request answered by `doc` (the deck's
 * folder) or the built app, so nothing else is reachable.
 */
async function openExportPage(
  browser: Browser,
  app: AppSource,
  origin: string,
  doc: (name: string) => Promise<DocResponse>,
) {
  const page = await browser.newPage({ serviceWorkers: 'block' })
  await page.route('**/*', async (route) => {
    try {
      const url = new URL(route.request().url())
      // Nothing leaves this origin, including requests from CSS and embedded SVGs.
      if (url.origin !== origin || route.request().method() !== 'GET') return route.abort()
      const path = decodeURIComponent(url.pathname)
      if (path.startsWith(DOC)) {
        const name = path.slice(DOC.length)
        if (!resourceType(name)) return route.fulfill({ status: 404 })
        const served = await doc(name)
        if ('status' in served) return route.fulfill(served)
        return route.fulfill({
          body: served.body,
          contentType: resourceType(name) ?? 'application/octet-stream',
        })
      }
      // koma carries only its own text faces (THM-013); the others are the computer's to have.
      if (unshippedTextFont(path)) return route.fulfill({ status: 404 })
      if ('url' in app) return route.continue()
      const body = await appFile(app.dist, path.slice(1) || 'index.html')
      return route.fulfill({
        body,
        contentType: TYPES[extname(path).toLowerCase()] ?? 'application/octet-stream',
      })
    } catch {
      return route.fulfill({ status: 404 })
    }
  })
  await page.addInitScript((roles) => {
    ;(window as Window & { KOMA_TEXT_FONT_ROLES?: readonly string[] }).KOMA_TEXT_FONT_ROLES = roles
  }, SHIPPED_TEXT_FONT_ROLES)
  await page.goto(`${origin}/export.html`)
  await page.waitForFunction(() => 'komaExport' in window)
  return page
}

/** The deck read beside the page, then drawn to `job.to` in it. */
async function drawInPage(
  job: ExportJob,
  origin: string,
  reading: Promise<ExportFiles>,
  opening: ReturnType<typeof openExportPage>,
  verifiedBytes: Map<string, Buffer>,
  verify: (prefix: string) => void,
): Promise<ExportResult> {
  const files = await reading
  if (files.name === 'theme.koma') {
    const problems = readKomaTheme(job.text).problems
    if (problems.length)
      return { problems: [{ code: 'theme-folder', detail: problems.join('\n') }] }
  }
  const deck = buildDeck(job.text, undefined)
  // Classify the written spelling before model normalization can hide a reserved alias.
  const named = files.name === 'theme.koma' ? undefined : deck.frontmatter.theme
  if (named) themeSnapshotReference(named)
  const reference = files.name === 'theme.koma' ? undefined : (job.reference ?? deck.themeFolder)
  const reserved = reference ? themeSnapshotReference(reference) : undefined
  let theme: ExportThemeFiles | undefined
  try {
    if (!reserved && job.to !== 'theme-package' && files.name !== 'theme.koma')
      theme = await readExportTheme(files, job.text)
  } catch (error) {
    return { problems: [{ code: 'theme-folder', detail: String(error) }] }
  }
  const page = await opening
  const refs = deck.slides.flatMap((slide) => tableReferences(slide.content.root))
  const tables =
    job.to === 'theme-package'
      ? undefined
      : await loadTableResources(
          refs,
          async (path) => {
            const value = await files.readTable(path)
            const bytes = new Uint8Array(value.bytes)
            return { size: bytes.byteLength, arrayBuffer: async () => bytes.buffer }
          },
          () => true,
        )
  // The style sheets the deck's `css:` names, read from its folder or package (LANG-002).
  const cssFiles = await readDeckCssFiles(
    job.text,
    async (path) => new Uint8Array((await files.readStyle(path)).bytes),
  )
  const input = {
    text: job.text,
    cssFiles: cssFiles ? [...cssFiles] : undefined,
    name: job.packageAssets
      ? basename(job.file).replace(/\.komadoc$/i, '.koma')
      : basename(job.file),
    base: `${origin}${DOC}`,
    theme,
    tables: tables ? [...tables] : undefined,
    roleContrast: job.to === 'role-findings' || job.to === 'layout',
  }
  if (files.name === 'theme.koma' && job.to !== 'theme-package') {
    const resources = await themeClosure(
      files,
      'theme.koma',
      (v) => page.evaluate((i) => ((window as EW).komaExport as ExportApi).themePackage(i), v),
      job.text,
    )
    input.theme = {
      text: [['theme.koma', job.text], ...(cssFiles ?? [])],
      assets: resources
        .filter((resource) => resource.path !== 'theme.koma')
        .map((resource) => [
          resource.path,
          `data:${resourceType(resource.path)};base64,${Buffer.from(resource.bytes).toString('base64')}`,
        ]),
    }
  }
  if (job.to === 'theme-package' || reserved) {
    if (!reference) throw Error('No explicit theme.koma is selected')
    const themeFiles = await themeClosure(files, reference, (v) =>
      page.evaluate((i) => ((window as EW).komaExport as ExportApi).themePackage(i), v),
    )
    if (reserved) {
      const prefix = reserved.slice(2, -'theme.koma'.length)
      const covered = job.packageAssets
        ? job.packageAssets.filter((file) => file.path.startsWith(prefix))
        : themeFiles
      let verified: Awaited<ReturnType<typeof verifyThemeSnapshot>>
      try {
        verified = await verifyThemeSnapshot(reserved, covered)
      } catch (error) {
        if (!job.packageAssets) throw error
        return { problems: [{ code: 'theme-folder', detail: String(error) }] }
      }
      verify(prefix)
      const captured: ExportThemeFiles = { text: [], assets: [] }
      for (const file of verified.files) {
        const bytes = Buffer.from(file.bytes)
        verifiedBytes.set(file.path, bytes)
        const name = file.path.slice(prefix.length)
        if (name === 'theme.koma' || /\.css$/i.test(name))
          captured.text.push([name, new TextDecoder('utf-8', { fatal: true }).decode(bytes)])
        else
          captured.assets.push([
            name,
            `data:${resourceType(file.path)};base64,${bytes.toString('base64')}`,
          ])
      }
      input.theme = captured
    }
    if (job.to === 'theme-package') return { themeFiles }
  }
  // Each call runs in the page, so it reaches the export functions from there.
  if (job.to === 'motion-findings' || job.to === 'role-findings') {
    const findings = await page.evaluate(
      (i) => ((window as EW).komaExport as ExportApi).findings(i),
      input,
    )
    return { problems: [], findings }
  }
  if (job.to === 'layout') {
    const problems = await page.evaluate(
      (i) => ((window as EW).komaExport as ExportApi).layout(i),
      input,
    )
    if (
      problems.some(
        (problem) =>
          problem.code === 'theme-folder' ||
          problem.code === 'unsupported-document' ||
          problem.code === 'invalid-document',
      )
    )
      return { problems }
    const findings = await page.evaluate(
      (i) => ((window as EW).komaExport as ExportApi).findings(i),
      input,
    )
    return { problems, findings }
  }
  const problems = await page.evaluate(
    (i) => ((window as EW).komaExport as ExportApi).problems(i),
    input,
  )
  if (problems.length > 0) return { problems }
  const findings = await page.evaluate(
    (i) => ((window as EW).komaExport as ExportApi).findings(i),
    { ...input, staticOutput: job.to !== 'html', fonts: true },
  )
  if (job.to === 'html')
    return {
      findings,
      bytes: new TextEncoder().encode(
        await page.evaluate((i) => ((window as EW).komaExport as ExportApi).html(i), input),
      ),
    }
  if (job.to === 'pptx') {
    const pptx = await page.evaluate(
      (i) => ((window as EW).komaExport as ExportApi).pptxOrRefusal(i),
      input,
    )
    // A page PowerPoint cannot hold as drawn is refused, not written (CLI-007).
    if ('problems' in pptx) return { problems: pptx.problems, findings }
    return { findings, bytes: Buffer.from(pptx.pptx, 'base64'), cautions: pptx.cautions }
  }
  // Pictures of the pages need no hidden text for the formulas; a PDF does (EXP-001).
  await page.evaluate(([i, o]) => ((window as EW).komaExport as ExportApi).print(i, o), [
    input,
    {
      mathText: job.to !== 'png',
      ...(job.pdfLayout ? { layout: job.pdfLayout } : {}),
      ...(job.includeSkipped ? { includeSkipped: true } : {}),
      ...(job.includeSteps ? { includeSteps: true } : {}),
    },
  ] as const)
  await toPrintMedia(page)
  if (job.to === 'png') return { ...(await pagePictures(page, job.pages, job.width)), findings }
  return { findings, bytes: await page.pdf({ preferCSSPageSize: true, printBackground: true }) }
}
