// Checks that `@komalang/koma` (packages/koma) works on its own, as npm would install it,
// without publishing anything (docs/distribution.md):
//   node scripts/koma-pack-check.mjs [--no-build] [--keep]
// It builds the package, packs it with `npm pack` into a fresh folder outside the repository,
// lists the tarball and checks it against the language boundary (ADR language-boundary), then
// installs the tarball into another fresh folder and runs every `koma` command from there.
// Export needs an installed Chrome, Chromium or Edge (CLI-012); without one the export steps
// are reported as skipped, not passed.
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

/**
 * The words only KomaDocs may say, from the boundary's lists where the monorepo has them. The
 * language's own repository carries no such list, and its split audit shows none of the words
 * are there (REL-006), so the package's other refused words stand alone.
 */
const boundary = new URL('./language-side.mjs', import.meta.url)
const { PRIVATE_WORDS } = existsSync(boundary) ? await import(boundary.href) : { PRIVATE_WORDS: [] }

export const PACKAGE_DIR = 'packages/koma'

/** Every file the package may carry; anything else in the tarball is a boundary problem. */
export const ALLOWED_FILES = [
  /^package\.json$/,
  /^README(?:\.ja)?\.md$/,
  // The licence text the package's `license` names (REL-002).
  /^LICENSE$/,
  /^bin\/koma$/,
  /^dist-cli\/(?:koma|index)\.mjs$/,
  // The library's declared types (REL-004).
  /^index\.d\.ts$/,
  /^dist-cli\/chunks\/[\w.-]+\.mjs$/,
  // Each public module on its own, with its declarations and style sheets, for KomaDocs'
  // `@komalang/koma/<path>` imports (REL-008).
  /^dist-lib\/(?:[\w.-]+\/)*[\w.-]+\.(?:mjs|d\.mts|css)$/,
  /^dist\/(?:export\.html|build-info\.json|notices\.txt|pdf-asset-inventory\.json)$/,
  /^dist\/assets\/[\w.-]+$/,
  /^dist\/fonts\/cjk\/(?:(?:sans|mono)-\d+\.woff2|manifest\.json|NOTICE\.txt|OFL\.txt)$/,
  // Corresponding source the notices promise for the PDF reader's GPL font (notices.txt).
  /^dist\/sources\/[\w.-]+\.tar\.gz$/,
  // The summary and the writing reference for language models (REL-003).
  /^llms(?:-full)?\.txt$/,
  // JSON Schemas for `koma parse --json`, theme.json and a package's info.json (CLI-021).
  /^schemas\/[\w-]+\.schema\.json$/,
]

/** What belongs to KomaDocs or to development, by path, and why it must stay out. */
export const FORBIDDEN_FILES = [
  [/(?:^|\/)komadocs[^/]*$/, 'the komadocs command line'],
  [/(?:^|\/)komadocs-chunks\//, 'code only the komadocs command line loads'],
  [/^dist\/index\.html$/, 'the KomaDocs editor page'],
  [/^dist\/(?:app-shell\.json|sw\.js|manifest\.webmanifest)$/, 'the KomaDocs web app shell'],
  [/^dist\/(?:examples|icons)\//, 'KomaDocs samples and app icons'],
  [/^dist\/fonts\/cjk\/serif-/, 'the serif face, which stays with KomaDocs'],
  [/^dist\/fonts\/(?:cjk\/slices|editor)\//, "the editor's fonts and font slices"],
  [/(?:^|\/)(?:src|tests?|docs|node_modules|src-tauri)\//, 'source, tests or installed packages'],
  [/(?:\.map|(?<!\.d)\.tsx?|\.test\.mjs)$/, 'source maps, TypeScript sources or tests'],
]

/**
 * Words only KomaDocs' code names (`PRIVATE_WORDS`), and markers of app-only packages: the
 * macOS host's bridge and the terminal panel.
 */
export const FORBIDDEN_WORDS = [
  ...PRIVATE_WORDS,
  /komadocs-chunks\//,
  /__TAURI_INTERNALS__/,
  /@tauri-apps\//,
  /xterm-helper-textarea/,
]

/**
 * The files for language models teach the language alone: they never name the app, whose
 * own llms.txt is on its site (REL-003).
 */
export const isLanguageText = (path) => /^llms(?:-full)?\.txt$/.test(path)
export const LANGUAGE_TEXT_WORDS = [/komadocs/i, ...FORBIDDEN_WORDS]

/**
 * Files whose contents the boundary check reads: the code. The notices list the licences of
 * every KomaDocs distribution and may name its packages.
 */
export const isCode = (path) => /\.(?:mjs|js|css|html)$|^bin\//.test(path)

/** The words a file must not name: the code's, more for the llms files, none for the rest. */
function wordsFor(path) {
  if (isLanguageText(path)) return LANGUAGE_TEXT_WORDS
  return isCode(path) ? FORBIDDEN_WORDS : undefined
}

/**
 * Each boundary problem in a tarball's file list: `path: why`. `read` gives a code file's
 * contents by its path in the package.
 */
export function boundaryProblems(paths, read) {
  const problems = []
  for (const path of paths) {
    const forbidden = FORBIDDEN_FILES.find(([pattern]) => pattern.test(path))
    if (forbidden) problems.push(`${path}: ${forbidden[1]}`)
    else if (!ALLOWED_FILES.some((pattern) => pattern.test(path)))
      problems.push(`${path}: not on the package's list of files`)
    const words = wordsFor(path)
    if (!words) continue
    const text = read(path) ?? ''
    for (const word of words)
      if (word.test(text)) problems.push(`${path}: names ${word.source}, which only KomaDocs may`)
  }
  return problems
}

const IMPORT =
  /^\s*(?:import|export)\s[^'";]*?\bfrom\s*["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)|^\s*import\s*["']([^"']+)["']/gm

/** A package or file name, as opposed to a quoted fragment a line of code happens to contain. */
const SPECIFIER = /^(?:@[\w.-]+\/)?[\w.:-][\w./:@-]*$/

/** The packages a built bundle imports, by name; Node's built-ins and relative files left out. */
export function bareImports(text) {
  const names = new Set()
  for (const match of text.matchAll(IMPORT)) {
    const specifier = match[1] ?? match[2] ?? match[3]
    if (!SPECIFIER.test(specifier) || specifier.startsWith('.') || specifier.startsWith('node:'))
      continue
    const parts = specifier.split('/')
    names.add(specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0])
  }
  return [...names].sort()
}

/**
 * What is wrong with the package's dependencies for what its bundles import: a package
 * imported but not declared, declared but never imported, or pinned to another version than the
 * repository's own (which the bundles were built and tested against).
 */
export function dependencyProblems(imported, pkg, rootPkg) {
  const declared = pkg.dependencies ?? {}
  const repository = { ...rootPkg.devDependencies, ...rootPkg.dependencies }
  const problems = []
  for (const name of imported)
    if (!(name in declared)) problems.push(`${name} is imported but not in dependencies`)
  for (const [name, version] of Object.entries(declared)) {
    if (!imported.includes(name)) problems.push(`${name} is in dependencies but never imported`)
    if (repository[name] !== version)
      problems.push(`${name} is ${version} here but ${repository[name]} in the repository`)
  }
  return problems
}

/**
 * The package metadata still missing before `npm publish`, which the owner alone runs
 * (docs/distribution.md). The check fails on any of these and changes none of them.
 */
export function releaseGaps(pkg) {
  const gaps = []
  if (pkg.private !== false) gaps.push('private is still true')
  if (!/^\d+\.\d+\.\d+(?:-[\w.]+)?$/.test(pkg.version ?? '') || pkg.version === '0.0.0')
    gaps.push(`version is ${pkg.version ?? 'unset'}`)
  if (!pkg.license) gaps.push('license is unset')
  const url = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url
  if (!url) gaps.push('repository is unset')
  if (!pkg.files?.includes('LICENSE')) gaps.push('files does not list LICENSE')
  return gaps
}

/** The opening of each licence text the package may carry, by its SPDX identifier. */
export const LICENCE_TEXTS = {
  'Apache-2.0': /^\s*Apache License\s+Version 2\.0, January 2004\s/,
}

/**
 * What is wrong with the licence a tarball carries: `LICENSE` must be in it and hold the text of
 * the licence `package.json` names. `read` gives a file's contents by its path in the package.
 */
export function licenceProblems(pkg, paths, read) {
  if (!paths.includes('LICENSE')) return ['LICENSE is not in the package']
  const text = LICENCE_TEXTS[pkg.license]
  if (!text) return [`license ${pkg.license ?? 'unset'} has no known licence text`]
  return text.test(read('LICENSE')) ? [] : [`LICENSE does not hold the ${pkg.license} text`]
}

/** The tarball's top-level entries (two levels deep under dist and dist-cli), with counts. */
export function topLevel(paths) {
  const counts = new Map()
  for (const path of paths) {
    const parts = path.split('/')
    const key = /^dist/.test(parts[0]) && parts.length > 2 ? `${parts[0]}/${parts[1]}/` : path
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return [...counts].sort(([a], [b]) => a.localeCompare(b))
}

const megabytes = (bytes) => `${(bytes / 1_000_000).toFixed(1)} MB`

/** Fictional Markdown for `koma import`. */
const SAMPLE_MARKDOWN = `# Orchard report

Apples grew **well** this year in the fictional north field.

- Rows: 12
- Trees: 340
`

/** Whether a failed export failed only for want of a browser (CLI-012). */
export const noBrowser = (stderr) =>
  /needs Google Chrome, Chromium or Microsoft Edge|no browser at|KOMA_CHROMIUM_EXECUTABLE_PATH names/.test(
    stderr,
  )

/** Starts `koma mcp <file>`, sends `initialize` over stdio and returns the server's name. */
function mcpServerName(cwd, file) {
  return new Promise((done, fail) => {
    const child = spawn('npx', ['--no', '--', 'koma', 'mcp', file], { cwd })
    let out = '',
      err = ''
    const timer = setTimeout(() => {
      child.kill()
      fail(new Error(`no initialize reply within 30 s. ${err}`))
    }, 30_000)
    child.stderr.on('data', (chunk) => {
      err += chunk
    })
    child.stdout.on('data', (chunk) => {
      out += chunk
      for (const line of out.split('\n')) {
        let message
        try {
          message = JSON.parse(line)
        } catch {
          continue
        }
        if (message.id !== 1) continue
        clearTimeout(timer)
        child.stdin.end()
        child.kill()
        done(message.result?.serverInfo?.name)
      }
    })
    child.on('error', fail)
    child.stdin.write(
      `${JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-06-18',
          capabilities: {},
          clientInfo: { name: 'koma-pack-check', version: '0' },
        },
      })}\n`,
    )
  })
}

/** Splits Language Server output into its JSON messages, counting `Content-Length` in bytes. */
export function lspMessages(bytes) {
  const messages = []
  let at = 0
  for (;;) {
    const end = bytes.indexOf('\r\n\r\n', at)
    if (end < 0) break
    const length = Number(/content-length:\s*(\d+)/i.exec(bytes.subarray(at, end).toString())?.[1])
    if (!Number.isInteger(length) || bytes.length < end + 4 + length) break
    messages.push(JSON.parse(bytes.subarray(end + 4, end + 4 + length).toString('utf8')))
    at = end + 4 + length
  }
  return messages
}

/** What a `koma lsp` session got wrong, if anything (CLI-018). */
function lspProblem(lsp, pages) {
  if (lsp.name !== 'koma') return `serverInfo.name is ${lsp.name}`
  if (lsp.code !== 0) return `exit ${lsp.code} after shutdown`
  if (pages === 0) return 'the outline has no page'
  return undefined
}

/**
 * Starts `koma lsp --stdio` on a document (CLI-018): initialize, open, outline, shutdown and exit
 * over the base protocol. Resolves to the server's name, the outline and the exit code.
 */
function lspSession(cwd, file) {
  const uri = pathToFileURL(join(cwd, file)).href
  const text = readFileSync(join(cwd, file), 'utf8')
  const messages = [
    { id: 1, method: 'initialize', params: { capabilities: {} } },
    { method: 'initialized', params: {} },
    {
      method: 'textDocument/didOpen',
      params: { textDocument: { uri, languageId: 'koma', version: 1, text } },
    },
    { id: 2, method: 'textDocument/documentSymbol', params: { textDocument: { uri } } },
    { id: 3, method: 'shutdown' },
    { method: 'exit' },
  ]
  return new Promise((done, fail) => {
    const child = spawn('npx', ['--no', '--', 'koma', 'lsp', '--stdio'], { cwd })
    const out = []
    let err = ''
    const timer = setTimeout(() => {
      child.kill()
      fail(new Error(`no exit within 30 s. ${err}`))
    }, 30_000)
    child.stdout.on('data', (chunk) => out.push(chunk))
    child.stderr.on('data', (chunk) => {
      err += chunk
    })
    child.on('error', fail)
    child.on('close', (code) => {
      clearTimeout(timer)
      const replies = lspMessages(Buffer.concat(out))
      const reply = (id) => replies.find((m) => m.id === id)
      done({ code, name: reply(1)?.result?.serverInfo?.name, symbols: reply(2)?.result ?? [] })
    })
    for (const message of messages) {
      const body = JSON.stringify({ jsonrpc: '2.0', ...message })
      child.stdin.write(`Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`)
    }
    child.stdin.end()
  })
}

/**
 * A TypeScript program as a consumer writes it (REL-004): it imports the library by its package
 * name and uses each export and the node types. `@ts-expect-error` lines must stay errors, so
 * the types cannot quietly turn into `any`.
 */
export const TYPE_CONSUMER = `import { AST_VERSION, format, formatEdits, lint, parse } from '@komalang/koma'
import type { Change, Child, Finding, FormatEdits, Node, Point, Root } from '@komalang/koma'
import { formatKoma } from '@komalang/koma/core/lang/format'

const version: 1 = AST_VERSION
const tree: Root = parse('+++\\n[title: Orchard]\\n')
const findings: Finding[] = lint('+++\\n[title Orchard]\\n')
const tidy: string = format('+++\\n[title  : Orchard]\\n')
const edits: FormatEdits = formatEdits('+++\\n[title  : Orchard]\\n', { from: 4, to: 8 })
const changes: Change[] = edits.changes
const themed: Finding[] = lint('+++\\n[orchard: Pears]\\n', { themeSource: '===\\ntags:\\n  orchard: {extends: box}\\n===\\n' })
const start: Point = tree.position.start
const offsets = tree.children.map((child: Child) => {
  if (child.type === 'page') return child.body.start.offset
  if (child.type === 'element') return child.tagName?.length ?? 0
  return child.position.end.offset
})
const kinds = (node: Node): string[] =>
  'children' in node ? [node.type, ...node.children.flatMap(kinds)] : [node.type]
const codes = findings.map((finding) => \`\${finding.level} \${finding.code}\`)
// REL-008: a subpath module carries its own declarations.
const held: boolean = formatKoma('+++\\n[title  : Orchard]\\n').held
// @ts-expect-error a source is a string
parse(42)
// @ts-expect-error no such node type
tree.children.filter((child) => child.type === 'paragraph')
// @ts-expect-error a finding has no column
findings[0]?.column
// @ts-expect-error a theme is given as its text
lint('+++\\n', { themeSource: 1 })
export { changes, codes, kinds, offsets, start, themed, tidy, version }
`

/** The compiler settings of that consumer: strict, Node's own resolution, the types checked. */
export const TYPE_CONSUMER_CONFIG = {
  compilerOptions: {
    target: 'ES2023',
    lib: ['ES2023'],
    module: 'NodeNext',
    moduleResolution: 'NodeNext',
    strict: true,
    exactOptionalPropertyTypes: true,
    noUncheckedIndexedAccess: true,
    skipLibCheck: false,
    types: [],
    noEmit: true,
  },
  files: ['consumer.mts'],
}

/** Why a text file the package carries is missing or empty where npm installed it, if it is. */
/** CLI-021: each shipped JSON Schema parses and names its komalang.org address. */
export function installedSchemaProblems(dir) {
  const folder = join(dir, 'schemas')
  if (!existsSync(folder)) return ['schemas/ is not installed']
  const names = readdirSync(folder).filter((name) => name.endsWith('.schema.json'))
  if (names.length === 0) return ['schemas/ holds no schema']
  return names.flatMap((name) => {
    try {
      const { $id } = JSON.parse(readFileSync(join(folder, name), 'utf8'))
      return $id === `https://komalang.org/schemas/${name}`
        ? []
        : [`schemas/${name}: $id is ${$id}`]
    } catch {
      return [`schemas/${name} is not JSON`]
    }
  })
}

export function installedTextProblem(dir, name) {
  const path = join(dir, name)
  if (!existsSync(path)) return `${name} is not installed`
  if (!readFileSync(path, 'utf8').startsWith('# ')) return `${name} has no heading`
  return undefined
}

/**
 * REL-004: compiles TYPE_CONSUMER in `install` with the repository's own TypeScript, so the
 * declared types resolve through the package's `exports` as a consumer's compiler finds them.
 */
function typeConsumerProblem(root, install) {
  writeFileSync(join(install, 'consumer.mts'), TYPE_CONSUMER)
  writeFileSync(join(install, 'tsconfig.json'), `${JSON.stringify(TYPE_CONSUMER_CONFIG)}\n`)
  const tsc = join(root, 'node_modules/typescript/bin/tsc')
  const result = run(process.execPath, [tsc, '-p', 'tsconfig.json'], { cwd: install })
  if (result.status === 0) return undefined
  return (result.stdout || result.stderr).trim().split('\n').slice(0, 3).join(' ')
}

/**
 * REL-008: KomaDocs reads the language one way, by subpath; a module and its style sheet resolve
 * through `exports` in `install` as an installed package's consumer finds them.
 */
function subpathProblem(install) {
  const probe = [
    "const m = await import('@komalang/koma/core/lang/format')",
    "const { createRequire } = await import('node:module')",
    "const css = createRequire(process.cwd() + '/').resolve('@komalang/koma/render/slide.css')",
    "console.log(typeof m.formatKoma === 'function' && css.endsWith('/dist-lib/render/slide.css'))",
  ].join('; ')
  const result = run(process.execPath, ['--input-type=module', '-e', probe], { cwd: install })
  return result.stdout.trim() === 'true'
    ? undefined
    : result.stderr.trim() || 'no formatKoma or style sheet'
}

function run(command, args, options) {
  return spawnSync(command, args, { encoding: 'utf8', ...options })
}

async function main(argv) {
  const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
  const packageDir = join(root, PACKAGE_DIR)
  const keep = argv.includes('--keep')
  if (!argv.includes('--no-build')) {
    console.log('Building @komalang/koma…')
    execFileSync('npm', ['--prefix', PACKAGE_DIR, 'run', 'build'], { cwd: root, stdio: 'inherit' })
  }

  // Fresh folders outside the repository, so nothing resolves through its node_modules.
  const base = existsSync('/tmp') ? '/tmp' : tmpdir()
  const work = mkdtempSync(join(base, 'koma-pack-check-'))
  const failures = []
  try {
    const packed = JSON.parse(
      execFileSync('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', work], {
        cwd: packageDir,
        encoding: 'utf8',
      }),
    )[0]
    const tarball = join(work, packed.filename)
    const paths = packed.files.map((file) => file.path).sort()
    console.log(`\n${packed.filename}: ${packed.entryCount} files`)
    console.log(`  packed ${megabytes(packed.size)}, unpacked ${megabytes(packed.unpackedSize)}`)
    for (const [entry, count] of topLevel(paths))
      console.log(`  ${entry}${count > 1 ? ` (${count})` : ''}`)

    // The boundary, read from the tarball itself.
    const unpacked = join(work, 'unpacked')
    mkdirSync(unpacked)
    execFileSync('tar', ['-xzf', tarball, '-C', unpacked])
    const inPackage = (path) => join(unpacked, 'package', path)
    const read = (path) => readFileSync(inPackage(path), 'utf8')
    const boundary = boundaryProblems(paths, read)
    const pkg = JSON.parse(read('package.json'))
    if (Object.keys(pkg.bin ?? {}).join() !== 'koma')
      boundary.push(`package.json: bin must name koma alone, not ${Object.keys(pkg.bin ?? {})}`)
    const bundles = paths.filter((path) => /^dist-cli\/.*\.mjs$/.test(path))
    const imported = [...new Set(bundles.flatMap((path) => bareImports(read(path))))].sort()
    const rootPkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
    boundary.push(...dependencyProblems(imported, pkg, rootPkg))
    console.log(`\nBoundary: ${boundary.length === 0 ? 'ok' : `${boundary.length} problems`}`)
    for (const problem of boundary) console.log(`  ${problem}`)
    failures.push(...boundary.map((problem) => `boundary: ${problem}`))
    // The release metadata and licence, read from the packed package.json (REL-002).
    const release = [...releaseGaps(pkg), ...licenceProblems(pkg, paths, read)]
    console.log(
      `Release metadata: ${release.length === 0 ? `ok (${pkg.version}, ${pkg.license})` : `${release.length} problems`}`,
    )
    for (const problem of release) console.log(`  ${problem}`)
    failures.push(...release.map((problem) => `release: ${problem}`))

    // A fresh install of the tarball, as `npm i @komalang/koma` would make it.
    const install = join(work, 'install')
    mkdirSync(install)
    writeFileSync(join(install, 'package.json'), '{ "private": true }\n')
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
        join(base, 'koma-pack-cache'),
      ],
      { cwd: install, stdio: ['ignore', 'ignore', 'inherit'] },
    )
    const docs = join(install, 'docs')
    mkdirSync(docs)
    writeFileSync(join(docs, 'orchard.md'), SAMPLE_MARKDOWN)
    const results = []
    const koma = (args) => run('npx', ['--no', '--', 'koma', ...args], { cwd: docs })
    const step = (name, args, verify = () => undefined) => {
      const result = koma(args)
      const why =
        result.status !== 0
          ? `exit ${result.status}: ${(result.stderr || result.stdout).trim().split('\n')[0]}`
          : verify(result)
      results.push([name, why ? 'FAILED' : 'ok', why ?? ''])
      if (why) failures.push(`koma ${name}: ${why}`)
      return result
    }
    const has = (path) => (existsSync(join(docs, path)) ? undefined : `${path} was not written`)

    step('--help', ['--help'], (r) => (/Usage: koma/.test(r.stdout) ? undefined : 'no usage'))
    step('new', ['new', 'talk.koma', '--name', 'Orchard talk'], () => has('talk.koma'))
    step('import', ['import', 'orchard.md', '-o', 'orchard.koma'], () => has('orchard.koma'))
    step('check', ['check', 'talk.koma'])
    step('lint', ['lint', 'orchard.koma'])
    step('format', ['format', 'orchard.koma'])
    step('parse', ['parse', 'orchard.koma', '--json'], (r) => {
      let astVersion
      try {
        ;({ astVersion } = JSON.parse(r.stdout))
      } catch {
        return 'the Koma AST is not JSON'
      }
      // KAST-004: the version the output names has its schema in the package.
      const schema = `node_modules/@komalang/koma/schemas/koma-parse-v${astVersion}.schema.json`
      return existsSync(join(install, schema)) ? undefined : `no ${schema} for its astVersion`
    })
    step('pack', ['pack', 'talk.koma', '-o', 'talk.komadoc'], () => has('talk.komadoc'))
    step('theme copy', ['theme', 'copy', 'default', '-o', 'orchard-theme'], () =>
      has('orchard-theme/theme.koma'),
    )
    const talk = join(docs, 'talk.koma')
    writeFileSync(
      talk,
      readFileSync(talk, 'utf8').replace(/^theme: .*$/m, 'theme: ./orchard-theme/theme.koma'),
    )
    step('theme freeze', ['theme', 'freeze', 'talk.koma'], () =>
      /^theme: \.\/themes\/koma-snapshot-/m.test(readFileSync(talk, 'utf8'))
        ? undefined
        : 'theme: does not name the frozen copy',
    )
    let browser = true
    for (const to of ['html', 'pdf', 'pptx']) {
      const name = `export ${to}`
      if (!browser) {
        results.push([name, 'skipped', 'no browser'])
        continue
      }
      const args = ['export', 'talk.koma', '-o', `talk.${to}`]
      const first = koma(args)
      if (first.status === 2 && noBrowser(first.stderr)) {
        browser = false
        results.push([name, 'skipped', 'no Chrome, Chromium or Edge on this computer'])
        continue
      }
      const why =
        first.status !== 0
          ? `exit ${first.status}: ${first.stderr.trim().split('\n')[0]}`
          : has(`talk.${to}`)
      results.push([name, why ? 'FAILED' : 'ok', why ?? ''])
      if (why) failures.push(`koma ${name}: ${why}`)
    }
    try {
      const name = await mcpServerName(docs, 'talk.koma')
      const why = name === 'koma' ? undefined : `serverInfo.name is ${name}`
      results.push(['mcp', why ? 'FAILED' : 'ok', why ?? 'initialize → serverInfo koma'])
      if (why) failures.push(`koma mcp: ${why}`)
    } catch (error) {
      results.push(['mcp', 'FAILED', error.message])
      failures.push(`koma mcp: ${error.message}`)
    }
    try {
      const lsp = await lspSession(docs, 'talk.koma')
      const pages = lsp.symbols.filter((symbol) => symbol.name.startsWith('Page ')).length
      const why = lspProblem(lsp, pages)
      results.push([
        'lsp',
        why ? 'FAILED' : 'ok',
        why ?? `initialize → outline of ${pages} page(s) → exit 0`,
      ])
      if (why) failures.push(`koma lsp: ${why}`)
    } catch (error) {
      results.push(['lsp', 'FAILED', error.message])
      failures.push(`koma lsp: ${error.message}`)
    }
    const library = run(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        "const k = await import('@komalang/koma'); console.log(['parse','lint','format','formatEdits'].every((n) => typeof k[n] === 'function') && k.AST_VERSION === 1)",
      ],
      { cwd: install },
    )
    const libraryWhy = library.stdout.trim() === 'true' ? undefined : library.stderr.trim()
    results.push(['import library', libraryWhy ? 'FAILED' : 'ok', libraryWhy ?? ''])
    if (libraryWhy) failures.push(`library: ${libraryWhy}`)

    const subpathWhy = subpathProblem(install)
    results.push(['import subpath', subpathWhy ? 'FAILED' : 'ok', subpathWhy ?? ''])
    if (subpathWhy) failures.push(`subpath: ${subpathWhy}`)

    // A TypeScript consumer compiles against the installed types, with the repository's tsc.
    const typesWhy = typeConsumerProblem(root, install)
    results.push(['types', typesWhy ? 'FAILED' : 'ok', typesWhy ?? 'a strict consumer compiles'])
    if (typesWhy) failures.push(`types: ${typesWhy}`)

    // The files for language models sit at the installed package's root (REL-003).
    for (const name of ['llms.txt', 'llms-full.txt']) {
      const why = installedTextProblem(join(install, 'node_modules/@komalang/koma'), name)
      results.push([`ships ${name}`, why ? 'FAILED' : 'ok', why ?? ''])
      if (why) failures.push(why)
    }
    const schemaProblems = installedSchemaProblems(join(install, 'node_modules/@komalang/koma'))
    results.push([
      'ships schemas/',
      schemaProblems.length ? 'FAILED' : 'ok',
      schemaProblems.join('; '),
    ])
    failures.push(...schemaProblems)

    console.log(`\nInstalled koma in ${relative(base, install)} (outside the repository):`)
    for (const [name, status, note] of results)
      console.log(`  ${status.padEnd(7)} koma ${name}${note ? `  (${note})` : ''}`)
  } finally {
    if (keep) console.log(`\nKept ${work}`)
    else rmSync(work, { recursive: true, force: true })
  }
  if (failures.length > 0) {
    console.error(`\nkoma:pack-check failed: ${failures.length} problem(s)`)
    return 1
  }
  console.log('\nkoma:pack-check passed')
  return 0
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  process.exitCode = await main(process.argv.slice(2))
