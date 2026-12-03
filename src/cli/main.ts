/**
 * `koma` on disk (ADR-0019): runs a command with the real file system and streams. Built by
 * `npm run build:cli` into dist-cli/koma.mjs; run it as `npm run koma -- …` (CLI-001).
 *
 * Drawing, packaging and theme copying are loaded only by the commands that need them, so
 * lint, format, check and parse read no drawing code and need no browser (CLI-012).
 */

import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { bundleMismatch, cliCommit } from './bundle-commit'
import { pinReadOnlyFile } from './commands/mcp'
import { writeCliFile } from './disk-write'
import { findBrowser } from './find-browser'
import { type Env, run } from './koma'
import { missingTheme, ThemeMissing } from './shipped-theme-check'
import { decodeSource } from './source-bytes'

/** The built app beside this file's folder: dist-cli/koma.mjs and dist/export.html (CLI-007). */
const builtApp = () => {
  const dist = fileURLToPath(new URL('../dist/', import.meta.url))
  if (!existsSync(join(dist, 'export.html')))
    throw new Error(`the app is not built: run npm run build (looked in ${dist})`)
  return dist
}

/**
 * Warns once, before drawing (`export`, `check --layout`, `theme freeze`), when the app comes
 * from another commit than koma (CLI-007).
 */
let bundleChecked = false
const warnBundleMismatch = (dist: string) => {
  if (bundleChecked) return
  bundleChecked = true
  let info: string | undefined
  try {
    info = readFileSync(join(dist, 'build-info.json'), 'utf8')
  } catch {
    // Unbuilt or missing build-info.json is handled by bundleMismatch.
  }
  const warning = bundleMismatch(cliCommit, info, dist)
  if (warning) process.stderr.write(warning)
}

const env: Env = {
  read: (path) => readFileSync(path),
  exists: (path) => existsSync(path),
  sameFile: (a, b) => {
    try {
      const input = statSync(a),
        output = statSync(b)
      return input.dev === output.dev && input.ino === output.ino
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
      throw error
    }
  },
  write: writeCliFile,
  stdout: (text) => void process.stdout.write(text),
  stderr: (text) => void process.stderr.write(text),
  stdin: process.stdin,
  pinReadOnlyFile,
  makeFolder: (path) => void mkdirSync(path, { recursive: true }),
  packageDeck: async (file, text, version, preview) => {
    const { packageLocalDocument } = await import('./package')
    return packageLocalDocument(
      file,
      text,
      version,
      fileURLToPath(new URL('../dist/', import.meta.url)),
      preview,
    )
  },
  copyTheme: async (source, destination) => {
    const { copyTheme } = await import('./theme-copy')
    return copyTheme(source, destination)
  },
  freezeTheme: async (file, expectedVersion) => {
    const why = missingTheme('theme freeze', file, decodeSource(readFileSync(file)))
    if (why) throw new ThemeMissing(why)
    const dist = builtApp()
    warnBundleMismatch(dist)
    const { freezeTheme } = await import('./theme-snapshot')
    return freezeTheme(file, { dist }, expectedVersion)
  },
  readStyles: async (file, text) => {
    const { localFiles } = await import('./local-files')
    const { readDeckCssFiles } = await import('../io/public/deck-css-files')
    const files = await localFiles(resolve(file))
    return readDeckCssFiles(
      text,
      async (path) => new Uint8Array((await files.readStyle(path)).bytes),
    )
  },
  // An installed Chrome, Chromium or Edge, never a downloaded one (CLI-012).
  exportDeck: async (job) => {
    const dist = builtApp()
    warnBundleMismatch(dist)
    const browser = findBrowser(existsSync, job.browser)
    const { exportInBrowser } = await import('./browser')
    return exportInBrowser({ ...job, browser }, { dist })
  },
}

run(process.argv.slice(2), env).then(
  (code) => {
    process.exitCode = code
  },
  () => {
    process.exitCode = 2
  },
)
