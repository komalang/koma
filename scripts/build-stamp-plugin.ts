import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { rename, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Plugin } from 'vite'
import { modulesFingerprint } from '../bin/start.mjs'

/** What one build of the app is: the same value inside the app and in `build-info.json` (CLI-016). */
export interface BuildStamp {
  /** Changes with every build, even of the same commit. */
  id: string
  commit: string
  builtAt: string
  /** What people are shown, e.g. 0.0.0-dev-1234abc. */
  display: string
}

const STAGING = 'dist.next'

/** The commit being built, or `unknown` outside git. Read at build time, never when running. */
function commitOf(root: string): string {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
  } catch {
    return 'unknown'
  }
}

function stamp(root: string): BuildStamp {
  const commit = commitOf(root)
  const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version
  const builtAt = new Date().toISOString()
  return {
    id: `${commit.slice(0, 12)}-${builtAt}`,
    commit,
    builtAt,
    display: `${version}-dev-${commit.slice(0, 7)}`,
  }
}

/**
 * Stamps every build of the app (CLI-016). The stamp is compiled into the app and written last, as
 * `build-info.json`, once everything else is on disk. A build into `dist.next` then takes the place
 * of `dist` by renaming, so a running `komadocs open` never serves half of a build: the old `dist`
 * stays as `dist.prev` for pages that still load its parts.
 */
export function buildStamp(): Plugin {
  const root = resolve(import.meta.dirname, '..')
  const value = stamp(root)
  let outDir = ''
  return {
    name: 'build-stamp',
    config: () => ({ define: { __KOMA_BUILD__: JSON.stringify(value) } }),
    configResolved(config) {
      // A dev server and the unit tests close a bundle too; only a build has one to stamp.
      if (config.command === 'build') outDir = resolve(config.root, config.build.outDir)
    },
    async closeBundle() {
      if (!outDir || !existsSync(outDir)) return
      const info = join(outDir, 'build-info.json')
      await writeFile(`${info}.tmp`, `${JSON.stringify(value)}\n`)
      await rename(`${info}.tmp`, info)
      if (basename(outDir) !== STAGING) return
      const live = join(dirname(outDir), 'dist'),
        previous = join(dirname(outDir), 'dist.prev')
      await rm(previous, { recursive: true, force: true })
      if (existsSync(live)) await rename(live, previous)
      await rename(outDir, live)
    },
  }
}

/**
 * The commit `koma` itself is built from, compiled into the command line as `__KOMA_CLI_COMMIT__`,
 * so it can tell when the app it draws with comes from another commit (CLI-007). The build also
 * writes `build-info.json` beside it with that commit and a fingerprint of the installed packages,
 * which `bin/koma` compares with node_modules on every start (CLI-001).
 */
export function cliBuildCommit(): Plugin {
  const root = resolve(import.meta.dirname, '..')
  const commit = commitOf(root)
  let outDir = ''
  return {
    name: 'cli-build-commit',
    config: () => ({ define: { __KOMA_CLI_COMMIT__: JSON.stringify(commit) } }),
    configResolved(config) {
      if (config.command === 'build') outDir = resolve(config.root, config.build.outDir)
    },
    async closeBundle() {
      if (!outDir || !existsSync(outDir)) return
      const modules = modulesFingerprint(
        pathToFileURL(join(root, 'node_modules/.package-lock.json')),
      )
      await writeFile(join(outDir, 'build-info.json'), `${JSON.stringify({ commit, modules })}\n`)
    },
  }
}
