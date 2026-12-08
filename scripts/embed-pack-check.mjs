// Checks that `@komalang/embed` (packages/embed) works on its own, from another origin than the
// page it is embedded in, without publishing anything (EMB-003, docs/distribution.md):
//   node scripts/embed-pack-check.mjs [--no-build] [--keep] [--headed]
// It builds the package, packs it with `npm pack` into a fresh folder outside the repository and
// checks the file list, then installs the tarball into another fresh folder. Two local servers on
// different origins serve what was installed and a fictional course page under a strict Content
// Security Policy; a browser opens the page and checks that `<koma-preview>` draws and turns pages,
// `<koma-editor>` edits, and `<koma-playground>` redraws typed text, with no request to any third
// origin and no policy violation.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join, normalize, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isDirectExecution } from './cli-entrypoint.mjs'
import { bareImports, releaseGaps, topLevel } from './koma-pack-check.mjs'

export const PACKAGE_DIR = 'packages/embed'
export const PACKAGE_NAME = '@komalang/embed'

/** Every file the package may carry; anything else in the tarball is a problem. */
export const ALLOWED_FILES = [
  /^package\.json$/,
  /^README(?:\.ja)?\.md$/,
  /^dist\/(?:loader\.js|frame\.html|notices\.txt)$/,
  /^dist\/[\w.-]+\.(?:js|mjs|css)$/,
  /^dist\/fonts\/cjk\/(?:slices\.css|OFL\.txt|(?:sans|mono)-\d+\.\w+\.woff2)$/,
]

/** What must stay out, and why. */
export const FORBIDDEN_FILES = [
  [/(?:^|\/)(?:src|tests?|docs|node_modules)\//, 'source, tests or installed packages'],
  [/\.(?:map|tsx?)$/, 'source maps or TypeScript sources'],
]

/** The language site's own address: the package must never reach it unless a page says so. */
export const OWN_SITE = /https?:\/\/(?:[\w-]+\.)*komalang\.org/

/** Whether a packed file is code that runs on a reader's page. */
const isCode = (path) => /\.(?:js|mjs|html|css)$/.test(path)

/** Each problem with a tarball's file list: `path: why`. `read` gives a file's text by path. */
export function fileProblems(paths, read) {
  const problems = []
  for (const path of paths) {
    const forbidden = FORBIDDEN_FILES.find(([pattern]) => pattern.test(path))
    if (forbidden) problems.push(`${path}: ${forbidden[1]}`)
    else if (!ALLOWED_FILES.some((pattern) => pattern.test(path)))
      problems.push(`${path}: not on the package's list of files`)
    if (!isCode(path)) continue
    const text = read(path) ?? ''
    if (OWN_SITE.test(text)) problems.push(`${path}: names komalang.org, so it could load from it`)
    if (/\.m?js$/.test(path)) {
      const imported = bareImports(text)
      if (imported.length) problems.push(`${path}: imports ${imported.join(', ')} by name`)
    }
  }
  for (const needed of ['dist/loader.js', 'dist/frame.html', 'dist/fonts/cjk/slices.css'])
    if (!paths.includes(needed)) problems.push(`${needed}: missing`)
  return problems
}

/** Each `exports` target the package names that the tarball does not carry. */
export function exportProblems(pkg, paths) {
  return Object.entries(pkg.exports ?? {})
    .filter(([, target]) => !paths.includes(String(target).replace(/^\.\//, '')))
    .map(([name, target]) => `exports ${name} names ${target}, which is not packed`)
}

/**
 * The policy a page that embeds the package needs at least, when the package is served from
 * `assets`: its scripts and its drawing frame from there, and nothing inline (EMB-003).
 */
export const hostPolicy = (assets) =>
  [
    "default-src 'none'",
    `script-src 'self' ${assets}`,
    `frame-src ${assets}`,
    "img-src 'self' data:",
    "style-src 'self'",
    "connect-src 'self'",
    "base-uri 'none'",
    "object-src 'none'",
  ].join('; ')

/**
 * The policy the package's own folder can send with `frame.html`: the frame runs the renderer's
 * scripts and styles from its own origin, reads the sample's pictures and files from the pages
 * that embed it, and may be framed only by them.
 */
export const framePolicy = (hosts) =>
  [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data: ${hosts}`,
    "font-src 'self' blob: data:",
    `connect-src 'self' blob: data: ${hosts}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    `frame-ancestors ${hosts}`,
  ].join('; ')

/** The requests that went neither to the page's origin nor to the package's. */
export function foreignRequests(urls, origins) {
  return urls.filter((url) => {
    if (/^(?:data|blob|about):/.test(url)) return false
    return !origins.includes(new URL(url).origin)
  })
}

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
}

/** A static server for `folder` on 127.0.0.1 or localhost; `headers(path)` adds headers. */
function serve(folder, hostname, headers) {
  const server = createServer((request, response) => {
    const path = decodeURIComponent(new URL(request.url ?? '/', 'http://x').pathname)
    const file = normalize(join(folder, path.endsWith('/') ? `${path}index.html` : path))
    if (!file.startsWith(folder + sep) || !existsSync(file)) {
      response.writeHead(404).end()
      return
    }
    response.writeHead(200, {
      'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      ...headers(file),
    })
    response.end(readFileSync(file))
  })
  return new Promise((ready) =>
    server.listen(0, hostname, () => {
      const { port } = server.address()
      ready({ server, origin: `http://${hostname}:${port}` })
    }),
  )
}

/** A fictional course page with each embed, its text inline, and the loader from `assets`. */
export function hostPage(assets) {
  const sample = (title, second) =>
    `===\ntitle: ${title}\ntheme: default\n===\n\n+++\n\n[title: Pears ripen late]\n[main:\n  - Twelve rows in the north field.\n]\n\n+++\n\n[title: ${second}]\n`
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Week 3: orchard surveys (a fictional course page)</title>
  </head>
  <body>
    <h1>Week 3: orchard surveys</h1>
    <koma-preview id="preview"><script type="text/koma">${sample('Survey notes', 'Plums came early')}</script></koma-preview>
    <koma-editor id="editor"><script type="text/koma">${sample('Editing practice', 'Cherries next')}</script></koma-editor>
    <koma-playground id="playground" file="survey.koma"><script type="text/koma">${sample('Try it', 'Apples last')}</script></koma-playground>
    <script type="module" src="${assets}/loader.js"></script>
  </body>
</html>
`
}

const megabytes = (bytes) => `${(bytes / 1_000_000).toFixed(1)} MB`

/** Polls `test` until it returns a truthy value or `ms` pass. */
async function until(what, test, ms = 60_000) {
  const end = Date.now() + ms
  let last
  while (Date.now() < end) {
    try {
      last = await test()
      if (last) return last
    } catch (error) {
      last = error.message
    }
    await new Promise((wait) => setTimeout(wait, 200))
  }
  throw new Error(`${what} (last: ${String(last)})`)
}

/** Opens the host page and runs each embed; returns the failed steps. */
async function browse(host, assets, headed) {
  const { chromium } = await import('playwright')
  const browser = await chromium.launch({ headless: !headed })
  const results = []
  try {
    const context = await browser.newContext()
    const page = await context.newPage()
    const requested = []
    const errors = []
    page.on('request', (request) => requested.push(request.url()))
    page.on('pageerror', (error) => errors.push(error.message))
    // In every document, the drawing frame's too.
    await context.addInitScript(() => {
      window.__violations = []
      document.addEventListener(
        'securitypolicyviolation',
        (event) => window.__violations.push(`${event.effectiveDirective} ${event.blockedURI}`),
        true,
      )
    })
    const step = async (name, run) => {
      try {
        const note = await run()
        results.push([name, 'ok', note ?? ''])
      } catch (error) {
        results.push([name, 'FAILED', error.message.split('\n')[0]])
      }
    }
    const text = (selector) => page.locator(selector).first().textContent()
    const frameOf = async (selector) => {
      const handle = await page.locator(`${selector} iframe`).elementHandle()
      return handle?.contentFrame()
    }
    const shown = async (selector) =>
      (await frameOf(selector))?.locator('#pages > .slide:not([hidden])').textContent()

    await page.goto(`${host}/`)
    await step('<koma-preview> draws in a frame from the other origin', async () => {
      await until('the page count reads 1 / 2', async () =>
        /1\s*\/\s*2/.test((await text('#preview .count')) ?? ''),
      )
      const frame = await until('the frame draws', () => frameOf('#preview'))
      if (!frame.url().startsWith(`${assets}/frame.html#parent=`))
        throw new Error(`the frame is at ${frame.url()}`)
      await until('the first page shows', async () =>
        /Pears ripen late/.test((await shown('#preview')) ?? ''),
      )
      await until('the frame is shown', () => page.locator('#preview iframe').isVisible())
      return frame.url().split('#')[0]
    })
    await step('<koma-preview> turns pages', async () => {
      await page.locator('#preview .next').click()
      await until('the count reads 2 / 2', async () =>
        /2\s*\/\s*2/.test((await text('#preview .count')) ?? ''),
      )
      await until('the second page shows', async () =>
        /Plums came early/.test((await shown('#preview')) ?? ''),
      )
    })
    await step('<koma-editor> edits and says so', async () => {
      await page.evaluate(() => {
        window.__changed = ''
        document
          .getElementById('editor')
          ?.addEventListener('koma-change', (event) => (window.__changed = event.detail.text))
      })
      const field = page.locator('#editor textarea')
      await until('the sample is in the editor', async () =>
        /Cherries next/.test(await field.inputValue()),
      )
      await field.click()
      await field.press('ControlOrMeta+End')
      await page.keyboard.type('\n[main: Seen from the ridge]')
      await until('koma-change carries the typed text', () =>
        page.evaluate(() => window.__changed.includes('Seen from the ridge')),
      )
      await until('the coloured copy follows', async () =>
        /Seen from the ridge/.test((await text('#editor .highlight')) ?? ''),
      )
      await until('Reset appears', () => page.locator('#editor .reset').isVisible())
    })
    await step('<koma-playground> redraws typed text', async () => {
      const field = page.locator('#playground textarea')
      await until('the sample is in the editor', async () =>
        /Apples last/.test(await field.inputValue()),
      )
      await field.click()
      await field.press('ControlOrMeta+End')
      await page.keyboard.type('\n\n+++\n\n[title: Quinces typed here]\n')
      await until('the count reads 3 pages', async () =>
        /\/\s*3/.test((await text('#playground koma-preview .count')) ?? ''),
      )
      const frame = await until('the frame draws', () => frameOf('#playground koma-preview'))
      await until('the typed page is drawn', async () =>
        /Quinces typed here/.test((await frame.locator('#pages').textContent()) ?? ''),
      )
    })
    await step('only the page and the package are reached', async () => {
      const foreign = foreignRequests(requested, [host, assets])
      if (foreign.length) throw new Error(foreign.slice(0, 3).join(', '))
      return `${requested.length} requests`
    })
    await step('no policy violation, script error or failed draw', async () => {
      const violations = []
      for (const frame of page.frames())
        violations.push(
          ...((await frame.evaluate(() => window.__violations).catch(() => [])) ?? []),
        )
      const failed = await page.locator('koma-preview .status:not([hidden])').allTextContents()
      const problems = [...violations, ...errors, ...failed.filter((t) => !/^\s*$/.test(t))]
      if (problems.length) throw new Error(problems.slice(0, 3).join(' | '))
    })
  } finally {
    await browser.close()
  }
  return results
}

/** Packs the package into `work`, prints its contents and returns the tarball and its problems. */
function pack(packageDir, work) {
  const packed = JSON.parse(
    execFileSync('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', work], {
      cwd: packageDir,
      encoding: 'utf8',
    }),
  )[0]
  const tarball = join(work, packed.filename)
  const paths = packed.files.map((file) => file.path).sort()
  const isChunk = (path) => /^dist\/[^/]+\.m?js$/.test(path)
  console.log(`\n${packed.filename}: ${packed.entryCount} files`)
  console.log(`  packed ${megabytes(packed.size)}, unpacked ${megabytes(packed.unpackedSize)}`)
  for (const [entry, count] of topLevel(paths.filter((path) => !isChunk(path))))
    console.log(`  ${entry}${count > 1 ? ` (${count})` : ''}`)
  console.log(`  dist/*.js (${paths.filter(isChunk).length})`)

  const unpacked = join(work, 'unpacked')
  mkdirSync(unpacked)
  execFileSync('tar', ['-xzf', tarball, '-C', unpacked])
  const read = (path) => readFileSync(join(unpacked, 'package', path), 'utf8')
  const pkg = JSON.parse(read('package.json'))
  const problems = [...fileProblems(paths, read), ...exportProblems(pkg, paths)]
  if (Object.keys(pkg.dependencies ?? {}).length)
    problems.push('package.json: a self-contained bundle has no dependencies')
  console.log(`\nFiles: ${problems.length === 0 ? 'ok' : `${problems.length} problems`}`)
  for (const problem of problems) console.log(`  ${problem}`)
  const gaps = releaseGaps(pkg)
  if (gaps.length > 0) console.log(`Before publishing (owner only): ${gaps.join('; ')}`)
  return { tarball, problems }
}

/** Installs the tarball into a fresh folder, as `npm i @komalang/embed` would; returns its dist. */
function install(tarball, folder, cache) {
  mkdirSync(folder)
  writeFileSync(join(folder, 'package.json'), '{ "private": true }\n')
  console.log('\nInstalling the tarball…')
  execFileSync(
    'npm',
    [
      'install',
      tarball,
      '--no-audit',
      '--no-fund',
      '--ignore-scripts',
      '--no-update-notifier',
      '--cache',
      cache,
    ],
    { cwd: folder, stdio: ['ignore', 'ignore', 'inherit'] },
  )
  return join(folder, 'node_modules', PACKAGE_NAME, 'dist')
}

/**
 * Serves the installed folder on localhost and a course page on 127.0.0.1, two origins, each
 * with its policy; returns both origins and the servers.
 */
async function serveBoth(installed, site) {
  mkdirSync(site)
  let hostOrigin = ''
  const assetServer = await serve(installed, 'localhost', (file) => ({
    'Access-Control-Allow-Origin': '*',
    'Cross-Origin-Resource-Policy': 'cross-origin',
    ...(file.endsWith('.html') ? { 'Content-Security-Policy': framePolicy(hostOrigin) } : {}),
  }))
  const assets = assetServer.origin
  const hostServer = await serve(site, '127.0.0.1', (file) =>
    file.endsWith('.html') ? { 'Content-Security-Policy': hostPolicy(assets) } : {},
  )
  hostOrigin = hostServer.origin
  writeFileSync(join(site, 'index.html'), hostPage(assets))
  console.log(`\nServing the package at ${assets} and a course page at ${hostOrigin}`)
  return { assets, host: hostOrigin, servers: [assetServer.server, hostServer.server] }
}

async function main(argv) {
  const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
  if (!argv.includes('--no-build')) {
    console.log(`Building ${PACKAGE_NAME}…`)
    execFileSync('npm', ['--prefix', PACKAGE_DIR, 'run', 'build'], { cwd: root, stdio: 'inherit' })
  }

  // Fresh folders outside the repository, so nothing resolves through its node_modules.
  const base = existsSync('/tmp') ? '/tmp' : tmpdir()
  const work = mkdtempSync(join(base, 'embed-pack-check-'))
  const failures = []
  const servers = []
  try {
    const { tarball, problems } = pack(join(root, PACKAGE_DIR), work)
    failures.push(...problems)
    const folder = join(work, 'install')
    const installed = install(tarball, folder, join(base, 'koma-pack-cache'))
    const served = await serveBoth(installed, join(work, 'site'))
    servers.push(...served.servers)
    for (const [name, status, note] of await browse(
      served.host,
      served.assets,
      argv.includes('--headed'),
    )) {
      console.log(`  ${status.padEnd(7)} ${name}${note ? `  (${note})` : ''}`)
      if (status !== 'ok') failures.push(`${name}: ${note}`)
    }
    console.log(`\nInstalled in ${relative(base, folder)} (outside the repository)`)
  } finally {
    for (const server of servers) server.close()
    if (argv.includes('--keep')) console.log(`\nKept ${work}`)
    else rmSync(work, { recursive: true, force: true })
  }
  if (failures.length > 0) {
    console.error(`\nembed:pack-check failed: ${failures.length} problem(s)`)
    return 1
  }
  console.log('\nembed:pack-check passed')
  return 0
}

if (isDirectExecution(import.meta.url)) process.exitCode = await main(process.argv.slice(2))
